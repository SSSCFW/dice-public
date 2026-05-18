import aiosqlite
import os

from server.database import alldata

DATABASE = "main.db"

async def connect_db():
    db_path = DATABASE
    if not os.path.exists(db_path):
        open(db_path, mode="w")
    conn = await aiosqlite.connect(db_path)
    return conn

class Database:
    def __init__(self, conn):
        self.conn: aiosqlite.Connection = conn

    async def fetchrow(self, sql, *place, conn=None):
        if conn is None:
            conn = self.conn
        cur = await conn.execute(sql, *place)
        row = await cur.fetchone()
        await cur.close()
        return row

    async def fetch(self, sql, *place, conn=None):
        if conn is None:
            conn = self.conn
        cur = await conn.execute(sql, *place)
        rows = await cur.fetchall()
        await cur.close()
        return rows
    
    async def execute(self, sql, *place, conn=None):
        if conn is None:
            conn = self.conn
        result = await conn.execute(sql, *place)
        return result
    
    async def create_tables(self):
        await self.execute("""
            CREATE TABLE IF NOT EXISTS reward (
                clear INTEGER PRIMARY KEY,
                text TEXT
            )
        """)
        await self.execute("""
            CREATE TABLE IF NOT EXISTS difficulty (
                id INTEGER PRIMARY KEY
            )
        """)
        await self.execute("""
            CREATE TABLE IF NOT EXISTS flags (
                id INTEGER PRIMARY KEY,
                value INTEGER
            )
        """)
        await self.execute("""
            CREATE TABLE IF NOT EXISTS space (
                space_id INTEGER,
                field_id INTEGER,
                difficulty INTEGER,
                x INTEGER,
                y INTEGER,
                event INTEGER,
                PRIMARY KEY (space_id, field_id, difficulty),
                FOREIGN KEY (field_id) REFERENCES fields(field_id) ON DELETE CASCADE
            )
        """)
        await self.execute("""
            CREATE TABLE IF NOT EXISTS fields (
                field_id INTEGER PRIMARY KEY,
                loop_mode BOOLEAN,
                background TEXT
            )
        """)
        await self.execute("""
            CREATE TABLE IF NOT EXISTS current_position (
                space_id INTEGER,
                PRIMARY KEY (space_id),
                FOREIGN KEY (space_id) REFERENCES space(space_id) ON DELETE CASCADE
            )
        """)
        await self.execute("""
            CREATE TABLE IF NOT EXISTS current_field (
                field_id INTEGER,
                PRIMARY KEY (field_id),
                FOREIGN KEY (field_id) REFERENCES fields(field_id) ON DELETE CASCADE
            )
        """)
        await self.conn.commit()

    async def get_reward(self, clear):
        rows = await self.fetchrow("SELECT text FROM reward WHERE clear = ?", (clear,))
        if rows is None:
            return ""
        return rows[0]
    
    async def get_all_rewards(self):
        """全ての報酬を取得"""
        rows = await self.fetch("SELECT clear, text FROM reward ORDER BY clear")
        rewards = {}
        for row in rows:
            rewards[row[0]] = row[1]
        return rewards
    
    async def set_reward(self, clear, text):
        """報酬を設定"""
        await self.execute("INSERT OR REPLACE INTO reward (clear, text) VALUES (?, ?)", (clear, text))
        await self.conn.commit()
    

    async def get_flags(self, key_id):
        rows = await self.fetchrow("SELECT value FROM flags WHERE id = ?", (key_id,))
        if rows is None:
            return None
        return rows[0]
    
    async def set_flags(self, key_id, value):
        await self.execute("INSERT OR REPLACE INTO flags (id, value) VALUES (?, ?)", (key_id, value))
        return value

    async def get_difficulty(self):
        rows = await self.fetchrow("SELECT id FROM difficulty")
        if rows is None:
            return 0
        return rows[0]
    
    async def set_difficulty(self, difficulty):
        row = await self.fetchrow("SELECT id FROM difficulty")
        if row is None:
            await self.execute("INSERT INTO difficulty (id) VALUES (?)", (difficulty,))
        else:
            await self.execute("UPDATE difficulty SET id = ?", (difficulty,))
        await self.conn.commit()
        return

    async def add_field(self, field_id, background, loop_mode=False):
        await self.execute("INSERT INTO fields (field_id, loop_mode, background) VALUES (?, ?, ?)", (field_id, loop_mode, background))
        await self.conn.commit()
        return
    
    async def get_field_background(self, field_id):
        row = await self.fetchrow("SELECT background FROM fields WHERE field_id = ?", (field_id,))
        if row is None:
            return None
        return row[0]
    
    async def get_field_loop(self, field_id):
        row = await self.fetchrow("SELECT loop_mode FROM fields WHERE field_id = ?", (field_id,))
        if row is None:
            return None
        return row[0]
    
    async def delete_field(self, field_id):
        await self.execute("DELETE FROM fields WHERE field_id = ?", (field_id,))
        await self.conn.commit()
        return
    
    async def set_field_loop(self, field_id, loop_mode):
        await self.execute("UPDATE fields SET loop_mode = ? WHERE field_id = ?", (loop_mode, field_id))
        await self.conn.commit()
        return
    
    async def add_space(self, space_id, field_id, x, y, event=0):
        difficulty = await self.get_difficulty()
        await self.execute("INSERT INTO space (space_id, field_id, x, y, event, difficulty) VALUES (?, ?, ?, ?, ?, ?)", (space_id, field_id, x, y, event, difficulty))
        await self.conn.commit()
        return
    
    async def set_space_event(self, space_id, field_id, event):
        difficulty = await self.get_difficulty()
        await self.execute("UPDATE space SET event = ? WHERE space_id = ? AND field_id = ? AND difficulty = ?", (event, space_id, field_id, difficulty))
        await self.conn.commit()
        return
    
    async def update_space_position(self, space_id, field_id, x, y):
        difficulty = await self.get_difficulty()
        await self.execute("UPDATE space SET x = ?, y = ? WHERE space_id = ? AND field_id = ? AND difficulty = ?", (x, y, space_id, field_id, difficulty))
        await self.conn.commit()
        return

    async def get_max_space_id(self, field_id):
        difficulty = await self.get_difficulty()
        row = await self.fetchrow("SELECT MAX(space_id) FROM space WHERE field_id = ? AND difficulty = ?", (field_id, difficulty))
        if row[0] is None:
            return 0
        return row[0]
    
    async def get_min_space_id(self, field_id):
        difficulty = await self.get_difficulty()
        row = await self.fetchrow("SELECT MIN(space_id) FROM space WHERE field_id = ? AND difficulty = ?", (field_id, difficulty))
        if row[0] is None:
            return 0
        return row[0]

    async def get_space(self, space_id, field_id):
        difficulty = await self.get_difficulty()
        row = await self.fetchrow("SELECT * FROM space WHERE space_id = ? AND field_id = ? AND difficulty = ? ORDER BY space_id", (space_id, field_id, difficulty))
        if row is None:
            return None
        return row
    
    async def get_space_event(self, space_id, field_id):
        difficulty = await self.get_difficulty()
        row = await self.fetchrow("SELECT event FROM space WHERE space_id = ? AND field_id = ? AND difficulty = ?", (space_id, field_id, difficulty))
        if row is None:
            return None
        return row[0]

    async def delete_space(self, space_id, field_id):
        difficulty = await self.get_difficulty()
        await self.execute("DELETE FROM space WHERE space_id = ? AND field_id = ? AND difficulty = ?", (space_id, field_id, difficulty))
        await self.conn.commit()
        return

    async def get_spaces_in_field(self, field_id):
        difficulty = await self.get_difficulty()
        rows = await self.fetch("SELECT space_id, field_id, x, y, event FROM space WHERE field_id = ? AND difficulty = ?", (field_id, difficulty))
        if rows is None:
            return []

        return [{"space_id": row[0], "field_id": row[1], "x": row[2], "y": row[3], "event": row[4]} for row in rows]

    async def get_field_info(self, field_id):
        row = await self.fetchrow("SELECT field_id, loop_mode, background FROM fields WHERE field_id = ?", (field_id,))
        if row is None:
            return None
        return {"field_id": row[0], "loop_mode": row[1], "background": row[2], "name": alldata.fields_id.get(row[0], "Unknown")}

    async def get_space_move(self, current_space_id, field_id, move):
        # 現在のspace_idを基準に、move番目に大きいspace_idの行を取得
        loop_mode = await self.get_field_loop(field_id)
        difficulty = await self.get_difficulty()
        if move == 0:
            row = await self.fetchrow("SELECT * FROM space WHERE space_id = ? AND field_id = ? AND difficulty = ?", (current_space_id, field_id, difficulty))
            return row[0]
        elif move > 0:
            rows = await self.fetch(
                "SELECT * FROM space WHERE field_id = ? AND space_id > ? AND difficulty = ? ORDER BY space_id ASC LIMIT ?",
                (field_id, current_space_id, difficulty, move)
            )
            if len(rows) < move:
                if not loop_mode:
                    return await self.get_max_space_id(field_id)
                return await self.get_space_move(await self.get_min_space_id(field_id), field_id, move - len(rows) - 1)
            return rows[-1][0]
        else:  # move < 0
            rows = await self.fetch(
                "SELECT * FROM space WHERE field_id = ? AND space_id < ? AND difficulty = ? ORDER BY space_id DESC LIMIT ?",
                (field_id, current_space_id, difficulty, abs(move))
            )
            if len(rows) < abs(move):
                if not loop_mode:
                    return await self.get_min_space_id(field_id)
                return await self.get_space_move(await self.get_max_space_id(field_id), field_id, move + len(rows) + 1)
            return rows[-1][0]
    
    async def set_current_position(self, space_id):
        row = await self.fetchrow("SELECT space_id FROM current_position")
        if row is None:
            await self.execute("INSERT INTO current_position (space_id) VALUES (?)", (space_id,))
        else:
            await self.execute("UPDATE current_position SET space_id = ?", (space_id,))
        await self.conn.commit()

    async def get_current_position(self):
        row = await self.fetchrow("SELECT space_id FROM current_position")
        if row is None:
            return None
        return row[0]
    
    async def set_current_field(self, field_id):
        row = await self.fetchrow("SELECT field_id FROM current_field")
        if row is None:
            await self.execute("INSERT INTO current_field (field_id) VALUES (?)", (field_id,))
        else:
            await self.execute("UPDATE current_field SET field_id = ?", (field_id,))
        await self.conn.commit()

    async def get_current_field(self):
        row = await self.fetchrow("SELECT field_id FROM current_field")
        if row is None:
            return 0
        return row[0]
    
    async def init_data(self):
        if not await self.get_field_background(0):
            await self.add_field(0, "草原.png")
            await self.add_field(1, "雪原.png")
            await self.add_field(2, "森林.png")
            await self.add_field(3, "砂漠.png")
            await self.add_field(4, "火山.png")
            await self.add_field(5, "城.png")
            await self.add_field(6, "field_main_map.png")
        if not await self.get_current_field():
            await self.set_current_field(0)
            
        # デフォルト報酬を初期化（存在しない場合のみ）
        if not await self.get_reward(1):
            await self.set_reward(1, "8等 ？？？？？？？？？？？<br>7等 ？？？？？？？？？？？")
            await self.set_reward(2, "6等 ？？？？？？？？？？？<br>5等 ？？？？？？？？？？？")
            await self.set_reward(3, "4等 ？？？？？？？？？？？")
            await self.set_reward(4, "3等 ？？？？？？？？？？？")
            await self.set_reward(5, "2等 ？？？？？？？？？？？")
            await self.set_reward(6, "1等 ？？？？？？？？？？？")
        
        await self.conn.commit()
        return
    
    async def is_exist_difficulty(self, field_id, difficulty):
        row = await self.fetchrow("SELECT * FROM space WHERE field_id = ? AND difficulty = ?", (field_id, difficulty))
        if row is None:
            return False
        return True
    
    async def max_existing_difficulty(self, field_id):
        row = await self.fetchrow("SELECT MAX(difficulty) FROM space WHERE field_id = ?", (field_id,))
        if row[0] is None:
            return None
        return row[0]
    
    async def set_enable_candy_space(self):
        await self.execute("UPDATE space SET event = 13 WHERE event = 18")
        await self.conn.commit()
        return
    
    async def copy_space_from_difficulty(self, field_id, from_difficulty, to_difficulty):
        rows = await self.fetch("SELECT space_id, field_id, x, y, event FROM space WHERE field_id = ? AND difficulty = ?", (field_id, from_difficulty))
        for row in rows:
            await self.execute(
                "INSERT INTO space (space_id, field_id, x, y, event, difficulty) VALUES (?, ?, ?, ?, ?, ?)",
                (row[0], row[1], row[2], row[3], row[4], to_difficulty)
            )
        await self.conn.commit()
        return