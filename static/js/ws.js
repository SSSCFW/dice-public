var wsProtocol = location.protocol === 'https:' ? 'wss://' : 'ws://';
var ws = new WebSocket(wsProtocol + location.host + '/ws');

ws.onmessage = function(event) {
    var data = JSON.parse(event.data);
    if (data.type == "sync_space") {
        loadSpaces(data.space);
    }
    if (data.type == "sync_position") {
        loadPosition(data.position);
    }
    if (data.type == "sync_add_space") {
        loadSpaces(data.space);
    }
    if (data.type == "sync_add_position") {
        loadPosition(data.position);
    }
};

/*
function sendMessage() {
    emit("send_message", {"message": "こんにちは"});
}
*/

function emit(type,data) {
    Object.assign(data, {type: type});
    ws.send(JSON.stringify(data));
}
