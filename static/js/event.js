let last_space_dice = null;
let happening_active = false;

const eventHandlers = {
    moveEvent: (data, owner) => moveEvent(data, owner),
    candyEvent: (data, owner) => candyEvent(data, owner),
    bossEvent: (data, owner) => bossEvent(data, owner),
    happeningEvent: (data, owner) => happeningEvent(data, owner)
}

function eventRouter(data) {
    if (!data.event) return;
    let event = JSON.parse(data.event);
    const handler = eventHandlers[event.event];
    console.log(handler);
    if (handler) {
        handler(event, data.owner);
    }
}

async function moveEvent(data, owner) {
    const move = data.move;
    console.log("[moveEvent] move:", move, " owner:", owner);
    if (data.text) {
        const text = move > 0 ? `<span style="color: lime;">${move}マス</span>先に移動！` : `<span style="color: red;">${-move}マス</span>戻ることになってしまった。。。`;
        sendText(text, 2000);
    }
    if (owner) { // 送信者のみ実行
        await sleep(2000);
        clearEventInfo(); // イベント情報をクリア
        movePosition(move);
        console.log("Moved position by event:", move);
    }
}

async function candyEvent(data, owner) {
    const message = data.message;
    const candy_space_id = data.space_id;
    sendText(message, 2000);
    await sleep(2000);
    if (candy_space_id !== -1) {
        setSpaceImage(candy_space_id, eventSpaces[18]); // お菓子取得後マス画像に変更
    }
}

function setSpaceImage(space_id, image_path) {
    console.log("[setSpaceImage] space_id:", space_id, " image_path:", image_path);
    const spaceElement = document.getElementById(`space-${space_id}`);
    if (spaceElement) {
        spaceElement.src = `${DOMAIN}/${image_path}`;
    }
}

function bossEvent(data, owner) {
    const message = data.message;
    const necessaryDice = data.dice;
    setLastSpaceDiceRoll(necessaryDice);
    sendText(message, 4000);
}

function happeningEvent(data, owner) {
    const message = data.message;
    happening_active = true;
    setHappeningInfo();
    sendText(message, 5000);
}