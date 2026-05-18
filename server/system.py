from quart import Quart, render_template, websocket
from server import dec, dice
import json
import traceback
from server.database import alldata

async def router(ws, data):
    try:
        func_name = data.get("type", "")
        handler = dec.websocket_handlers.get(func_name)
        if handler and callable(handler):
            await handler(ws, data)
        else:
            print(f"Function {func_name} not found or not callable.")
    except Exception as e:
        print(f"Error in router: {e}\n{traceback.format_exc()}")
        await ws.send(json.dumps({"error": "Internal server error"}))

def response_data(data, response):
    response["type"] = data.get("type", "")
    return str(json.dumps(response))

def response_event(event, response):
    response["event"] = event
    return str(json.dumps(response))

@dec.websocket("send_message")
async def send_message(ws, data):
    message = data.get("message", "")
    await ws.send(response_data(data, {"message": message}))

@dec.websocket("add_space")
async def sync_add_space(ws, data):
    x = data.get("x", 0)
    y = data.get("y", 0)
    space, status = await dice.add_space(x, y)
    await alldata.broadcast(response_data(data, {"space": space}))
    #await ws.send(response_data(data, {"space": space}))

@dec.websocket("add_current_position")
async def sync_add_current_position(ws, data):
    move = int(data.get("move", 0))
    force = data.get("force", False)
    field_id = await alldata.db.get_current_field()
    position, space_id, actual_move, status = await dice.add_current_position(move)
    result, event_data = await dice.current_space_event(ws, data, field_id, space_id, actual_move, force=force)
    client_only = None
    print("Result of current_space_event:", result)
    print("Move:", move)
    print("--------")
    if result == "next_field":
        return
    if result == "event":
        client_only = ws
        print("Sending event data:", event_data)
        await ws.send(response_data(data, {"position": position, "event": event_data, "owner": True}))
    await alldata.broadcast(response_data(data, {"position": position, "event": event_data, "owner": False}), client_only)

@dec.websocket("delete_space")
async def sync_delete_space(ws, data):
    space_id = int(data.get("space_id", 0))
    spaces, status = await dice.delete_space(space_id)
    await alldata.broadcast(response_data(data, {"spaces": spaces}))

@dec.websocket("set_field_loop")
async def sync_set_field_loop(ws, data):
    loop_mode = bool(data.get("loop_mode", False))
    await dice.set_field_loop(loop_mode)
    await alldata.broadcast(response_data(data, {"loop_mode": loop_mode}))

@dec.websocket("set_space_event")
async def sync_set_space_event(ws, data):
    space_id = int(data.get("space_id", 0))
    field_id = int(data.get("field_id", 0))
    event = int(data.get("event", 0))
    spaces, status = await dice.set_space_event(space_id, field_id, event)
    await alldata.broadcast(response_data(data, {"spaces": spaces}))

@dec.websocket("get_last_space")
async def get_last_space(ws, data):
    move = await alldata.db.get_flags(1)
    await ws.send(response_data(data, {"move": move}))

@dec.websocket("sync_space")
async def sync_space(ws, data):
    space = data.get("space", {})
    await ws.send(response_data(data, {"space": space}))

@dec.websocket("sync_position")
async def sync_position(ws, data):
    position = data.get("position", {})
    await ws.send(response_data(data, {"position": position}))

@dec.websocket("set_difficulty")
async def sync_set_difficulty(ws, data):
    difficulty = int(data.get("difficulty", 0))
    result, status = await dice.set_difficulty(difficulty)
    await alldata.broadcast(response_data(data, result))

@dec.websocket("get_difficulty")
async def sync_get_difficulty(ws, data):
    result, status = await dice.get_difficulty()
    await ws.send(response_data(data, result))

@dec.websocket("next_field")
async def sync_next_field(ws, data):
    next_difficulty = data.get("difficulty", None)
    force = data.get("force", False)
    next_difficulty = int(next_difficulty) if next_difficulty is not None and next_difficulty.isdigit() else None
    result, status = await dice.next_field(next_difficulty, debug=True, force=force)
    await alldata.broadcast(response_data(data, result))

@dec.websocket("get_space")
async def sync_get_space(ws, data):
    space_id = int(data.get("space_id", 0))
    field = await alldata.db.get_current_field()
    result, status = await dice.get_spaces()
    field_info = await alldata.db.get_field_info(field)
    await ws.send(response_data(data, {"spaces": result, "field": field_info}))

@dec.websocket("dice_roll")
async def sync_dice_roll(ws, data):
    # 送信者以外はロールしない
    await alldata.broadcast(response_data(data, {"result": data.get("result", 0), "roll": False}), ws) 
    # 送信者にロール命令を送信
    await ws.send(response_data(data, {"result": data.get("result", 0), "roll": True}))

@dec.websocket("send_dice_message")
async def sync_send_dice_message(ws, data):
    move = data.get("move", 0)
    duration = data.get("duration", 5000)
    await alldata.broadcast(response_data(data, {"move": move, "duration": duration}))

@dec.websocket("sync_main_map")
async def sync_main_map(ws, data):
    show = data.get("show", False)
    clear = data.get("clear", 0)
    await alldata.broadcast(response_data(data, {"show": show, "clear": clear}))

@dec.websocket("set_clear_flag")
async def set_clear_flag(ws, data):
    clear = int(data.get("clear", 0))
    await alldata.db.set_flags(2, clear)
    await alldata.broadcast(response_data(data, {"clear": clear}))

@dec.websocket("get_clear_flag")
async def get_clear_flag(ws, data):
    clear = await alldata.db.get_flags(2)
    await alldata.broadcast(response_data(data, {"clear": clear}))

@dec.websocket("set_speed_mode")
async def set_speed_mode(ws, data):
    speed_mode = data.get("speed_mode", False)
    await alldata.db.set_flags(3, 1 if speed_mode else 0)
    await alldata.broadcast(response_data(data, {"speed_mode": speed_mode}))

@dec.websocket("get_speed_mode")
async def get_speed_mode(ws, data):
    speed_mode_value = await alldata.db.get_flags(3)
    speed_mode = speed_mode_value == 1
    await ws.send(response_data(data, {"speed_mode": speed_mode}))

@dec.websocket("get_happening_flag")
async def get_happening_flag(ws, data):
    happening_flag = await alldata.db.get_flags(4)
    await ws.send(response_data(data, {"happening_flag": happening_flag}))

@dec.websocket("get_position")
async def get_position_ws(ws, data):
    field = await alldata.db.get_current_field()
    space = await alldata.db.get_current_position()
    if not space:
        space = await alldata.db.get_min_space_id(field)
    pos = await alldata.db.get_space(space, field)
    print("Get Position - field:", field, " space:", space, " pos:", pos)
    if not pos:
        return await ws.send(response_data(data, {"error": "Position not found"}))
    await ws.send(response_data(data, {"x": pos[3], "y": pos[4]}))

@dec.websocket("get_field_loop")
async def get_field_loop_ws(ws, data):
    field_id = await alldata.db.get_current_field()
    loop_mode = await alldata.db.get_field_loop(field_id)
    await ws.send(response_data(data, {"loop_mode": loop_mode}))

@dec.websocket("get_next_difficulty")
async def get_next_difficulty(ws, data):
    flag = await alldata.db.get_flags(5)
    await ws.send(response_data(data, {"next_difficulty": flag}))

@dec.websocket("check_next_difficulty")
async def check_next_difficulty_ws(ws, data):
    difficulty = int(data.get("difficulty", 0))
    field_id = await alldata.db.get_current_field()
    next_field_id = field_id + 1
    
    # 次のフィールドが存在しない場合はループ
    if alldata.fields_id.get(next_field_id) is None:
        next_field_id = 0
    
    # 次のフィールドの指定難易度が存在するか確認
    exists = await alldata.db.is_exist_difficulty(next_field_id, difficulty)
    
    # 次のマップの最高難易度を取得
    max_difficulty = await alldata.db.max_existing_difficulty(next_field_id)
    await alldata.db.set_flags(5, difficulty)
    await ws.send(response_data(data, {
        "difficulty": difficulty,
        "exist": exists,
        "field_name": alldata.fields_id.get(next_field_id, "Unknown"),
        "next_field_id": next_field_id,
        "max_difficulty": max_difficulty
    }))

@dec.websocket("update_space_position")
async def sync_update_space_position(ws, data):
    space_id = int(data.get("space_id", 0))
    field_id = int(data.get("field_id", 0))
    x = float(data.get("x", 0))
    y = float(data.get("y", 0))
    spaces, status = await dice.update_space_position(space_id, field_id, x, y)
    await alldata.broadcast(response_data(data, {"spaces": spaces}))

@dec.websocket("set_field")
async def sync_set_field(ws, data):
    field_id = int(data.get("field_id", 0))
    await alldata.db.set_enable_candy_space()  # お菓子マスを有効化
    await alldata.db.set_current_field(field_id)
    min_space_id = await alldata.db.get_min_space_id(field_id)
    await alldata.db.set_current_position(min_space_id)
    spaces, status = await dice.get_spaces()
    field_info = await alldata.db.get_field_info(field_id)
    position = await alldata.db.get_space(min_space_id, field_id)
    loop_mode = await alldata.db.get_field_loop(field_id)
    print("Set Field - field_id:", field_id, " min_space_id:", min_space_id, " position:", position)
    await alldata.broadcast(response_data(data, {"spaces": spaces, "field": field_info, "position": {"x": position[3], "y": position[4]}, "loop_mode": loop_mode}))

@dec.websocket("show_custom_message")
async def show_custom_message(ws, data):
    message = data.get("message", "")
    await alldata.broadcast(response_data(data, {"message": message}))

@dec.websocket("hide_custom_message")
async def hide_custom_message(ws, data):
    await alldata.broadcast(response_data(data, {}))

@dec.websocket("get_reward")
async def get_reward_ws(ws, data):
    clear = int(data.get("clear", 0))
    text = await alldata.db.get_reward(clear)
    await ws.send(response_data(data, {"clear": clear, "text": text}))

@dec.websocket("get_all_rewards")
async def get_all_rewards_ws(ws, data):
    """全ての報酬を取得"""
    rewards = await alldata.db.get_all_rewards()
    await ws.send(response_data(data, {"rewards": rewards}))

@dec.websocket("set_reward")
async def set_reward_ws(ws, data):
    clear = int(data.get("clear", 0))
    text = data.get("text", "")
    await alldata.db.set_reward(clear, text)
    # 全クライアントに同期して報酬を更新
    rewards = await alldata.db.get_all_rewards()
    await alldata.broadcast(response_data(data, {"rewards": rewards}))
