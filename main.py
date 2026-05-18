import traceback
import aiohttp
import discord
from quart import Quart, render_template, websocket, request, send_file, session, redirect, url_for
from functools import wraps
from server import system
from server.database import database, alldata
from server import dice
import asyncio
import hmac
import json
import os
import shutil
import uuid
from dotenv import load_dotenv
load_dotenv()

app = Quart(__name__, static_folder='static', static_url_path='/static')
app.register_blueprint(dice.dice)
def env_bool(name, default=False):
    return os.getenv(name, str(default)).strip().lower() in ("1", "true", "yes", "on")

def required_env(name):
    value = os.getenv(name)
    if not value:
        raise RuntimeError(f"{name} is required. Set it in your environment or .env file.")
    return value

app.secret_key = required_env("DICE_SECRET_KEY")
alldata.debug = env_bool("DEBUG", False)

# パスワード認証設定
DICE_PASSWORD = required_env("DICE_PASSWORD")
ENABLE_DB_ADMIN = env_bool("ENABLE_DB_ADMIN", False)

# Discord WEBHOOK URL
DISCORD_WEBHOOK_URL = os.getenv("DISCORD_WEBHOOK_URL", "")

def login_required(f):
    """ログイン必須デコレーター"""
    @wraps(f)
    async def decorated_function(*args, **kwargs):
        if not session.get('logged_in'):
            return redirect(url_for('login'))
        return await f(*args, **kwargs)
    return decorated_function

@app.route("/login", methods=["GET", "POST"])
async def login():
    """ログインページ"""
    if request.method == "POST":
        form = await request.form
        password = form.get("password", "")
        
        if hmac.compare_digest(password, DICE_PASSWORD):
            session['logged_in'] = True
            return redirect(url_for('root'))
        else:
            return await render_template("login.html", error="パスワードが間違っています")
    
    # すでにログイン済みの場合はルートへリダイレクト
    if session.get('logged_in'):
        return redirect(url_for('root'))
    
    return await render_template("login.html")

@app.route("/logout")
async def logout():
    """ログアウト"""
    session.pop('logged_in', None)
    return redirect(url_for('login'))

@app.route("/")
@login_required
async def root():
    return await render_template("root.html", view=False)

@app.route("/view")
@login_required
async def view():
    data, status = await dice.get_spaces()
    return await render_template("index.html", spaces=data, view=True, db_admin_enabled=False)

@app.route("/control")
@login_required
async def control():
    data, status = await dice.get_spaces()
    return await render_template("index.html", spaces=data, view=False, db_admin_enabled=ENABLE_DB_ADMIN)

@app.route("/api/db/download")
@login_required
async def download_db():
    """main.dbをダウンロード"""
    if not ENABLE_DB_ADMIN:
        return {"error": "Database admin API is disabled"}, 403
    try:
        return await send_file("main.db", as_attachment=True)
    except Exception as e:
        print(f"DB Download Error: {e}")
        return {"error": "An error occurred during download"}, 500

@app.route("/api/db/upload", methods=["POST"])
@login_required
async def upload_db():
    """DBファイルをアップロードしてmain.dbに置き換え"""
    if not ENABLE_DB_ADMIN:
        return {"error": "Database admin API is disabled"}, 403
    MAX_FILE_SIZE = 100 * 1024 * 1024  # 100MB
    SQLITE_MAGIC_NUMBER = b'SQLite format 3\x00'
    
    try:
        files = await request.files
        if 'file' not in files:
            return {"error": "No file uploaded"}, 400
        
        file = files['file']
        if file.filename == '':
            return {"error": "No file selected"}, 400
        
        # 一時ファイルとして保存
        
        temp_path = f"main_temp_{uuid.uuid4().hex}.db"
        await file.save(temp_path)
        
        try:
            # ファイルサイズチェック
            file_size = os.path.getsize(temp_path)
            print(f"Uploaded file size: {file_size} bytes")
            if file_size > MAX_FILE_SIZE:
                print("File too large")
                try:
                    os.remove(temp_path)
                except:
                    pass  # 削除失敗しても続行
                return {"error": f"File too large. Maximum size is 100MB (uploaded: {file_size / 1024 / 1024:.2f}MB)"}, 400
            
            # SQLiteマジックナンバーチェック
            with open(temp_path, 'rb') as f:
                header = f.read(16)
            
            if header != SQLITE_MAGIC_NUMBER:
                print("Invalid file format")
                try:
                    os.remove(temp_path)
                except:
                    pass  # 削除失敗しても続行
                return {"error": "Invalid file format. Please upload a valid SQLite database file."}, 400
            
            # 既存のDBをバックアップ
            if os.path.exists("main.db"):
                from datetime import datetime
                timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
                if not os.path.exists("backup_db"):
                    os.mkdir("backup_db")
                backup_path = f"backup_db/main_backup_{timestamp}.db"
                shutil.copy("main.db", backup_path)
                print(f"Backup created: {backup_path}")
            
            # 新しいDBに置き換え
            shutil.move(temp_path, "main.db")
            
            return {"success": True, "message": "Database uploaded successfully. Please reload to apply changes."}
        
        except Exception as e:
            # エラー時は一時ファイルを削除（失敗しても無視）
            print(f"Error processing uploaded file: {e}")
            try:
                if os.path.exists(temp_path):
                    os.remove(temp_path)
            except:
                print(f"Warning: Could not remove temp file: {temp_path}")
            raise
        
    except Exception as e:
        print(f"DB Upload Error: {e}")
        traceback.print_exc()
        return {"error": "An error occurred during upload"}, 500

@app.route("/api/db/reload", methods=["POST"])
@login_required
async def reload_db():
    """DBをリロード（再接続）"""
    if not ENABLE_DB_ADMIN:
        return {"error": "Database admin API is disabled"}, 403
    try:
        # 既存の接続をクローズ
        if alldata.db and alldata.db.conn:
            await alldata.db.conn.close()
        
        # 新しい接続を確立
        conn = await database.connect_db()
        alldata.db = database.Database(conn)
        await alldata.db.create_tables()
        await alldata.db.init_data()
        
        return {"success": True, "message": "Database reloaded successfully"}
    except Exception as e:
        print(f"DB Reload Error: {e}")
        import traceback
        traceback.print_exc()
        return {"error": "An error occurred during reload"}, 500

async def receiving():
    while True:
        data = await websocket.receive()
        try:
            json_data = json.loads(data)
        except json.JSONDecodeError:
            await websocket.send(json.dumps({"error": "Invalid JSON"}))
            continue
        await system.router(websocket, json_data)

@app.websocket("/ws")
async def ws():
    if not session.get('logged_in'):
        await websocket.close(1008, "Authentication required")
        return

    ws_obj = websocket._get_current_object()
    try:
        alldata.clients.add(ws_obj)
        consumer = asyncio.create_task(receiving())
        await asyncio.gather(consumer)
    except asyncio.CancelledError:
        # Handle disconnection here
        raise
    finally:
        alldata.clients.discard(ws_obj)

@app.before_serving
async def on_server_start():
    print("ready...")
    conn = await database.connect_db()
    alldata.db = database.Database(conn)
    await alldata.db.create_tables()
    await alldata.db.init_data()
    if alldata.debug:
        if DISCORD_WEBHOOK_URL:
            print("Debug mode: Backing up DB to Discord...")
            await backup_db()
        else:
            print("Debug mode enabled; DISCORD_WEBHOOK_URL is not set, skipping DB backup.")
        #await alldata.db.copy_space_from_difficulty(3, 1, 2)

async def backup_db():
    try:
        file = discord.File("main.db")
        async with aiohttp.ClientSession() as session:
            print("DB Sending...")
            webhook = discord.Webhook.from_url(DISCORD_WEBHOOK_URL, session=session)

            await webhook.send("dice main db", username="Dice-Webhook", file=file)
        print("DB Sending... Done")
        return {"res": "ok"}
    except:
        print(traceback.format_exc())


if __name__ == '__main__':
    app.run(
        host=os.getenv("HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "18703")),
        debug=alldata.debug,
    )
