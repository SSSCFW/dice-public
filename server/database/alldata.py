from typing import TYPE_CHECKING
if TYPE_CHECKING:
    from server.database import database

db: "database.Database" = None
clients = set()
debug = False

async def broadcast(message, sender=None):
    for ws in clients:
        if ws != sender:
            await ws.send(message)

fields_id = {
    0: "草原",
    1: "雪原",
    2: "森林",
    3: "砂漠",
    4: "火山",
    5: "城",
    6: "エクストラ"
}

spaces_id = {
    0: "通常マス",
    1: "-1",
    2: "-2",
    3: "-3",
    4: "-4",
    5: "-5",
    6: "-6",
    7: "+1",
    8: "+2",
    9: "+3",
    10: "+4",
    11: "+5",
    12: "+6",
    13: "お菓子マス",
    14: "ラスボスマス",
    15: "ハプニングマス",
    16: "スタートマス", # 見た目だけ
    17: "ゴールマス", # 見た目だけ
    18: "お菓子取得後マス" # 見た目だけ
}

space_move_id = {
    1: -1,
    2: -2,
    3: -3,
    4: -4,
    5: -5,
    6: -6,
    7: 1,
    8: 2,
    9: 3,
    10: 4,
    11: 5,
    12: 6,
}

flags = {
    1: "ラスボスマス指定出目",
    2: "現在クリア状態",
    3: "スピードモード",
    4: "ハプニングマスフラグ",
    5: "次の難易度"
}

