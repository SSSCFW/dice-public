import random
from quart import render_template, Blueprint, jsonify, request, session, redirect, url_for, websocket
from server.database import alldata
from server import system

dice = Blueprint("dice", __name__, url_prefix="/dice")
necessary_dice = None

@dice.route("/get/spaces", methods=["POST"])
async def get_spaces():
    field = await alldata.db.get_current_field()
    spaces = await alldata.db.get_spaces_in_field(field)
    return spaces, 200

async def add_space(x=None, y=None):
    current_field = await alldata.db.get_current_field()
    max_space_id = await alldata.db.get_max_space_id(current_field)
    await alldata.db.add_space(max_space_id + 1, current_field, x, y)
    space, status = await get_spaces()
    field_info = await alldata.db.get_field_info(current_field)
    await system.sync_position(websocket, {"type": "sync_position", "space": space, "field": field_info})
    return space, 200

async def delete_space(space_id=None):
    current_field = await alldata.db.get_current_field()
    await alldata.db.delete_space(space_id, current_field)
    spaces, status = await get_spaces()
    return spaces, 200

async def set_space_event(space_id=None, field_id=None, event=0):
    await alldata.db.set_space_event(space_id, field_id, event)
    spaces, status = await get_spaces()
    return spaces, 200

async def update_space_position(space_id=None, field_id=None, x=None, y=None):
    await alldata.db.update_space_position(space_id, field_id, x, y)
    spaces, status = await get_spaces()
    return spaces, 200

async def set_difficulty(difficulty=0):
    await alldata.db.set_difficulty(difficulty)
    field = await alldata.db.get_current_field()
    spaces = await alldata.db.get_spaces_in_field(field)
    field_info = await alldata.db.get_field_info(field)
    return {"difficulty": difficulty, "spaces": spaces, "field": field_info}, 200

async def get_difficulty():
    difficulty = await alldata.db.get_difficulty()
    return {"difficulty": difficulty}, 200

@dice.route("/get/position", methods=["POST"])
async def get_current_position():
    field = await alldata.db.get_current_field()
    space = await alldata.db.get_current_position()
    if not space:
        space = await alldata.db.get_min_space_id(field)
    pos = await alldata.db.get_space(space, field)
    if not pos:
        return {"error": "No position found"}, 404
    return {"x": pos[3], "y": pos[4]}, 200

@dice.route("/get/next_difficulty", methods=["POST"])
async def is_exist_next_difficulty():
    data = await request.get_json()
    difficulty = data.get("difficulty")
    field_id = await alldata.db.get_current_field()
    next_field_id = field_id + 1
    if alldata.fields_id.get(next_field_id) is None:
        next_field_id = 0
    is_exist = await alldata.db.is_exist_difficulty(next_field_id, difficulty)
    max_difficulty = await alldata.db.max_existing_difficulty(next_field_id)
    return {"exist": is_exist, "next_field_id": next_field_id, "field_name": alldata.fields_id.get(next_field_id, "Unknown"), "max_difficulty": max_difficulty}, 200

async def add_current_position(move=None):
    necessary_dice = await alldata.db.get_flags(1)
    happening_flag = await alldata.db.get_flags(4)
    current_space_id = await alldata.db.get_current_position()
    field_id = await alldata.db.get_current_field()
    if not current_space_id:
        current_space_id = await alldata.db.get_min_space_id(field_id)
    space_event_id = await alldata.db.get_space_event(current_space_id, field_id)
    # ラスボスマス処理
    if space_event_id == 14 and necessary_dice != 0:
        if move == necessary_dice:
            move = 0  # ゴール成功
        else:
            move = -move  # ゴール失敗で戻る
        await alldata.db.set_flags(1, 0)  # 出目フラグリセット
    
    # ハプニングマス処理
    if happening_flag != 0:
        if 1 <= move <= 3:
            move = 10  # 大きく進む
        elif 4 <= move <= 6:
            move = -10  # 大きく戻る
        await alldata.db.set_flags(4, 0)  # ハプニングフラグリセット
    
    space_id = await alldata.db.get_space_move(current_space_id, field_id, move)
    if space_id:
        await alldata.db.set_current_position(space_id)
    data, status = await get_current_position()
    #await system.sync_position(websocket, {"type": "sync_position", "position": data})
    return data, space_id, move, 200

async def set_field_loop(loop_mode=False):
    field_id = await alldata.db.get_current_field()
    await alldata.db.set_field_loop(field_id, loop_mode)
    return {"status": "success"}, 200

@dice.route("/get/field/loop", methods=["POST"])
async def get_field_loop():
    field_id = await alldata.db.get_current_field()
    loop_mode = await alldata.db.get_field_loop(field_id)
    return {"loop_mode": bool(loop_mode)}, 200


async def next_field(next_difficulty=None, debug=False, force=False):
    old_position, status = await get_current_position()
    current_field = await alldata.db.get_current_field()
    next_field_id = current_field + 1
    if next_difficulty is not None:
        if not force:
            if max_difficulty := await alldata.db.max_existing_difficulty(next_field_id):
                if not await alldata.db.is_exist_difficulty(next_field_id, next_difficulty):
                    next_difficulty = max_difficulty
        await alldata.db.set_difficulty(next_difficulty)
    clear = await alldata.db.set_flags(2, next_field_id)  # 現在のフィールドをクリア済みに設定
    difficulty = await alldata.db.get_difficulty()
    await alldata.db.set_enable_candy_space()  # お菓子マスを有効化
    field_background = await alldata.db.get_field_background(next_field_id)
    if not field_background:
        next_field_id = 0
    await alldata.db.set_current_field(next_field_id)
    spaces = await alldata.db.get_spaces_in_field(next_field_id)
    field_info = await alldata.db.get_field_info(next_field_id)
    old_field_info = await alldata.db.get_field_info(current_field)
    min_space_id = await alldata.db.get_min_space_id(next_field_id)
    await alldata.db.set_current_position(min_space_id)
    position, status = await get_current_position()
    loop_mode = await alldata.db.get_field_loop(next_field_id)
    print("Next Field - field_id:", next_field_id, " min_space_id:", min_space_id, " position:", position)
    return {
                "current_field": next_field_id, 
                "spaces": spaces, 
                "field": field_info, 
                "position": position,
                "old_position": old_position,
                "difficulty": difficulty,
                "old_field": old_field_info,
                "loop_mode": loop_mode,
                "debug": debug,
                "clear": clear,
                "goal": False

            }, 200


# 移動するたびに発動する
async def current_space_event(ws, data, field_id, space_id, move=None, force=False):
    global necessary_dice
    event_id = await alldata.db.get_space_event(space_id, field_id)
    print(f"Current space event: {event_id}")
    
    # ハプニング結果の判定（moveが±10の場合）
    if event_id == 15 and (move == 10 or move == -10) and await alldata.db.get_flags(4) == 1:
        print("Happening event move:", move)
        event = system.response_event("moveEvent", {"move": move, "text": False})
        return "event", event
    
    max_space_id = await alldata.db.get_max_space_id(field_id)
    is_last_boss_space_goal = event_id == 14 and move == 0 # ラスボスマスはmoveが0の時でゴール (それ以外の時moveはマイナス)
    if space_id == max_space_id and event_id != 14 or is_last_boss_space_goal:
        field_loop = await alldata.db.get_field_loop(field_id)
        if not field_loop:
            next_difficulty = data.get("difficulty", None)
            next_difficulty = int(next_difficulty) if next_difficulty is not None and next_difficulty.isdigit() else None
            # ループモードでなければ次のフィールドへ
            result, status = await next_field(next_difficulty, force=force)
            if is_last_boss_space_goal: # ゴールした時
                result["goal"] = True
            await alldata.broadcast(system.response_data({"type": "next_field"}, result))
            return "next_field", None
    # moveEvent | 戻る or 進むマス
    if event_id in alldata.space_move_id:
        move = alldata.space_move_id.get(event_id, 0)
        if move != 0:
            print("Move event triggered:", move)
            event = system.response_event("moveEvent", {"move": move, "text": True, "space_id": space_id})
            return "event", event
    if event_id == 13:
        candy_space_id = space_id
        if field_id != 6:  # エクストラフィールドの場合はお菓子マス無限
            await alldata.db.set_space_event(space_id, field_id, 18)  # お菓子取得後マスに変更
        else:
            candy_space_id = -1  # 無限を示す
        event = system.response_event("candyEvent", {"message": "お菓子マスに止まりました！お菓子をゲット！", "space_id": candy_space_id})
        return "event", event
    if event_id == 14:
        necessary_dice = random.randint(1, 6)
        await alldata.db.set_flags(1, necessary_dice)
        event = system.response_event("bossEvent", {"message": f"ラスボスマスに到達しました！<br>サイコロで {necessary_dice} を出せばゴールできます！", "dice": necessary_dice, "space_id": space_id})
        return "event", event
    if event_id == 15:
        await alldata.db.set_flags(4, 1)  # ハプニングマスフラグをセット
        event = system.response_event("happeningEvent", {"message": "ハプニングマス！<br>サイコロで1~3が出れば10マス進み、4~6が出れば10マス戻る！", "space_id": space_id})
        return "event", event
    return None, None