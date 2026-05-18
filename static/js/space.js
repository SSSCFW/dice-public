// HTTPSの場合はwss://、HTTPの場合はws://を使用
var wsProtocol = location.protocol === 'https:' ? 'wss://' : 'ws://';
var ws = new WebSocket(wsProtocol + location.host + '/ws');
var background = "static/img/background.png";
const BACKGROUND_IMG = new Image();

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

let current_space = null;
let onloaded = false;
let clear = 0;
let isSpeedMode = false;
let fastMoveUnlimited = false;
let addMode = false;
let loadPositionData = null; // loadPosition用のコールバックデータを保持

/*
 存在しない難易度に移動できるかどうか(マップ追加用)
 true: 移動可能。
 false: 移動不可。次のマップの最高難易度に強制的に移動する。ただし次の難易度が全てなかったら移動する。
*/
let forceNextDifficulty = false; 

// WebSocketメッセージハンドラーマップ
const messageHandlers = {
    sync_space: (data) => loadSpaces(data.space),
    sync_position: () => loadPosition(),
    add_space: (data) => loadSpaces(data.space),
    add_current_position: (data) => { // 通常移動
        console.log("[add_current_position] data:", data);
        loadPosition(false, data); // 移動後にイベント処理
    },
    delete_space: (data) => loadSpaces(data.spaces),
    set_space_event: (data) => loadSpaces(data.spaces),
    set_field_loop: (data) => {
        document.getElementById("loop-mode").checked = data.loop_mode;
        loadSpaces(current_space);
    },
    get_difficulty: (data) => {
        setDifficultyText(data.difficulty);
        setNextDifficulty(data.difficulty);
    },
    set_difficulty: (data) => {
        setDifficultyText(data.difficulty);
        setNextDifficulty(data.difficulty);
        loadSpaces(data.spaces);
    },
    next_field: async (data) => {
        if (!data.debug) {
            // アニメーション移動後にフィールド変更処理を実行
            setPosition(data.old_position.x, data.old_position.y, false, async function() {
                // 移動アニメーション完了後の処理
                await loadNextField(data);
            });
        } else {
            // デバッグモードの場合は即座に変更
            await loadNextField(data);
        }
    },
    get_space: (data) => {
        loadField(data.field);
        loadSpaces(data.spaces);
    },
    dice_roll: (data) => resultDiceRoll(data.result, data.roll),
    get_last_space: (data) => setLastSpaceDiceRoll(data.move),
    send_dice_message: (data) => sendDiceText(data.move, data.duration),
    sync_main_map: (data) => {
        const show = data.show;
        if (show) {
            showMainMap(clear);
        } else {
            hideMainMap();
        }
    },
    set_clear_flag: (data) => setClearFlag(data.clear),
    get_clear_flag: (data) => getClearFlag(data.clear),
    set_speed_mode: (data) => setSpeedMode(data.speed_mode),
    get_speed_mode: (data) => setSpeedMode(data.speed_mode),
    get_happening_flag: (data) => {
        if (data.happening_flag && data.happening_flag !== 0) {
            setHappeningInfo();
        }
    },
    get_position: (data) => {
        handleGetPosition(data);
    },
    get_field_loop: (data) => {
        document.getElementById("loop-mode").checked = data.loop_mode;
    },
    check_next_difficulty: (data) => {
        handleCheckNextDifficulty(data);
        handleCheckNextDifficultyMain(data);
    },
    update_space_position: (data) => loadSpaces(data.spaces),
    get_next_difficulty: (data) => getNextDifficulty(data.next_difficulty),
    set_field: (data) => {
        loadField(data.field);
        loadSpaces(data.spaces);
        handleGetPosition(data.position);
    },
    show_custom_message: (data) => {
        displayCustomMessage(data.message);
    },
    hide_custom_message: (data) => {
        clearCustomMessage();
    },
    get_all_rewards: (data) => {
        // 報酬データを更新
        if (data.rewards) {
            clear_rewards = data.rewards;
            updateClearRewards(clear);
        }
    },
    set_reward: (data) => {
        // 報酬データを更新して画面を再描画
        if (data.rewards) {
            clear_rewards = data.rewards;
            updateClearRewards(clear);
        }
    }
};

ws.onmessage = function(event) {
    const data = JSON.parse(event.data);
    
    // メッセージタイプに対応するハンドラーを実行
    const handler = messageHandlers[data.type];
    if (handler) {
        handler(data);
    }
    
    // 既存のeventRouterは移動後に実行
};

async function loadNextField(data) {
    const isGoal = data.goal || false;
    
    // 全体マップを表示
    setClearFlag(data.clear);
    showMainMap(clear);
    
    // クリア演出を表示
    await showClearEffect(data.old_field.name, isGoal);
    
    // 次のフィールドに切り替え
    loadField(data.field);
    loadSpaces(data.spaces);
    setPosition(data.position.x, data.position.y, true);
    setNextDifficulty(data.difficulty);
    
    // 全体マップを非表示にして次のマップへ
    hideMainMap();
    
    // 移動メッセージを表示
    if (isGoal) {
        sendText(`<span style="color: yellow;">${escapeHtml(data.old_field.name)}</span>をクリアしました！おめでとうございます！<br>
            すべてのマップをクリアしました！`, 5000);
    } else {
        sendText(`<span style="color: yellow;">${escapeHtml(data.field.name)}</span>に移動しました！`, 3000);
    }
}

async function showClearEffect(fieldName, isGoal) {
    return new Promise(async (resolve) => {
        // オーバーレイとメッセージを作成
        const overlay = document.createElement('div');
        overlay.className = 'clear-overlay';
        
        const message = document.createElement('div');
        message.className = 'clear-message';
        if (isGoal) {
            message.innerHTML = `GAME CLEAR！`;
            message.style.fontSize = "6em";
        } else {
            message.innerHTML = `${escapeHtml(fieldName)}<br>クリア！`;
            message.style.fontSize = "3em";
        }
        
        // フェードインアニメーション
        message.style.animation = 'messageFadeIn 0.5s ease-out';
        
        overlay.appendChild(message);
        document.body.appendChild(overlay);
        
        // クリアメッセージを表示
        await sleep(2000);
        
        // ゴールの場合は花火を打ち上げる
        if (isGoal) {
            await launchFireworks(300);
        }

        // 報酬演出を表示
        if (clear_rewards[clear]) {
            // フェードアウト
            message.style.animation = 'messageFadeOut 0.4s ease-in';
            await sleep(400);
            
            // 「報酬は...」
            message.innerHTML = `報酬は...`;
            message.style.fontSize = "2.5em";
            message.style.color = "";
            message.style.textShadow = "";
            message.style.animation = 'messageFadeIn 0.5s ease-out';
            await sleep(2500);
            
            // フェードアウト
            message.style.animation = 'messageFadeOut 0.4s ease-in';
            await sleep(400);
            
            // 「${clear_rewards[clear]}！！」
            message.innerHTML = `${clear_rewards[clear]}！！`;
            message.style.fontSize = "4em";
            message.style.color = "#FFD700";
            message.style.textShadow = `0 0 30px rgba(255, 215, 0, 0.9),
                                        0 0 60px rgba(255, 215, 0, 0.7),
                                        3px 3px 6px rgba(0, 0, 0, 0.9)`;
            message.style.animation = 'messageFadeIn 0.5s ease-out';
            
            if (isGoal) {
                await launchFireworks(150);
            }
            await sleep(1000);
        }
        
        
        
        // フェードアウト
        overlay.style.animation = 'overlayFadeOut 0.5s ease-in';
        await sleep(500);
        document.body.removeChild(overlay);
        
        resolve();
    });
}

async function launchFireworks(fireworkCount) {
    const colors = ['#FF1744', '#F50057', '#D500F9', '#651FFF', '#2979FF', '#00B0FF', '#00E5FF', '#1DE9B6', '#00E676', '#76FF03', '#FFEA00', '#FFC400', '#FF9100', '#FF3D00'];
    const launches = [];
    
    for (let i = 0; i < fireworkCount; i++) {
        launches.push((async () => {
            await sleep(Math.random() * 12000);
            createFirework(
                Math.random() * window.innerWidth,
                Math.random() * window.innerHeight * 0.6 + window.innerHeight * 0.2,
                colors[Math.floor(Math.random() * colors.length)]
            );
        })());
    }
    
    await Promise.all(launches);
}

function createFirework(x, y, color) {
    const particles = 30;
    
    for (let i = 0; i < particles; i++) {
        const particle = document.createElement('div');
        particle.className = 'firework';
        particle.style.left = x + 'px';
        particle.style.top = y + 'px';
        particle.style.backgroundColor = color;
        
        const angle = (Math.PI * 2 * i) / particles;
        const velocity = 50 + Math.random() * 100;
        const tx = Math.cos(angle) * velocity;
        const ty = Math.sin(angle) * velocity;
        
        particle.style.setProperty('--tx', tx + 'px');
        particle.style.setProperty('--ty', ty + 'px');
        particle.style.animation = `fireworkExplode ${0.8 + Math.random() * 0.4}s ease-out forwards`;
        
        document.body.appendChild(particle);
        
        setTimeout(() => {
            if (document.body.contains(particle)) {
                document.body.removeChild(particle);
            }
        }, 1500);
    }
}

ws.addEventListener('open', function (event) {
    getDifficulty();
    emit("get_space", {});
    emit("get_last_space", {});
    emit("get_clear_flag", {});
    emit("get_speed_mode", {});
    emit("get_happening_flag", {});
    emit("get_field_loop", {});
    emit("get_all_rewards", {}); // 報酬データを取得
    loadPosition(true); // 初期ロード時は即座に移動
    getLoopMode();
    emit("get_next_difficulty", {});
    /*
    // 初期難易度チェック
    setTimeout(() => {
        if (typeof fastDifficultyCheck === 'function') {
            fastDifficultyCheck();
        }
    }, 500);*/
});

function emit(type, data) {
    Object.assign(data, {type: type});
    ws.send(JSON.stringify(data));
}

$(document).ready(function() {
    const canvas = document.getElementById("line-pos");
    const context = canvas.getContext('2d');
    const nextDifficultyInput = document.getElementById("next-difficulty-select");
    const MAIN_MAP = document.getElementById("field_main_map");
    nextDifficultyInput.addEventListener("input", isExistNextDifficulty);
    
    // MAIN_MAP画像のロード時にリサイズを実行
    if (MAIN_MAP) {
        MAIN_MAP.addEventListener('load', function() {
            resizeMap();
        });
        // 既に読み込み済みの場合も実行
        if (MAIN_MAP.complete && MAIN_MAP.naturalWidth) {
            resizeMap();
        }
    }
    
    BACKGROUND_IMG.onload = function() {
        console.log("[ready] loaded background");
        
        resizeCanvas();
        context.drawImage(BACKGROUND_IMG, 0, 0, canvas.width, canvas.height);
        if (!onloaded) {
            console.log("[ready] init load");
            onloaded = true;
            //loadPosition(true); // 初期ロード時は即座に移動
            //getLoopMode();
        }
        loadSpaces(current_space);
    };
    BACKGROUND_IMG.src = background;
    canvas.addEventListener("click", addSpace, false);

    window.addEventListener('resize', function() {
        console.log("[ready] resize");
        resizeCanvas();
        resizeMap();
        context.drawImage(BACKGROUND_IMG, 0, 0, canvas.width, canvas.height);
        loadSpaces(current_space);
        loadPosition(true);
    });


    function resizeCanvas() {
        // 親要素の幅に合わせてcanvasサイズを変更
        const container = document.getElementById("field-container") || canvas.parentElement;
        const aspect = BACKGROUND_IMG.naturalWidth / BACKGROUND_IMG.naturalHeight;

        let width = container.clientWidth;
        let height = width / aspect;
        canvas.width = width;
        canvas.height = height;
    }

    function resizeMap() {
        if (!MAIN_MAP) return;
        
        // 画像が読み込まれていない場合はスキップ
        if (!MAIN_MAP.naturalWidth || !MAIN_MAP.naturalHeight) return;
        
        // 親要素のサイズを取得
        const container = MAIN_MAP.parentElement || document.body;
        const containerWidth = container.clientWidth || window.innerWidth;
        
        // アスペクト比を維持して幅と高さを計算
        const aspect = MAIN_MAP.naturalWidth / MAIN_MAP.naturalHeight;
        const width = containerWidth;
        const height = Math.round(width / aspect);

        // width/height属性とスタイルの両方を設定
        MAIN_MAP.width = width;
        MAIN_MAP.height = height;
        MAIN_MAP.style.width = width + "px";
        MAIN_MAP.style.height = height + "px";
    }
    
});

function loadPosition(instant = false, data = null) {
    loadPositionData = { instant, data };
    console.log("[loadPosition] emit get_position");
    emit("get_position", {});
}

function handleGetPosition(response) {
    const { instant, data } = loadPositionData || { instant: false, data: null };
    let x = response.x;
    let y = response.y;
    console.log("[handleGetPosition] x:", x, " y:", y, " instant:", instant);
    setPosition(x, y, instant, function() {
        if (data) {
            console.log("[handleGetPosition] executing eventRouter with data:", data);
            eventRouter(data);
        }
    });
}

function setPosition(x, y, instant = false, callback = null) {
    console.log("[setPosition] ", x, y, "instant:", instant);
    const canvas = document.getElementById("line-pos");
    const position = document.getElementById("position");
    position.style.display = "block";
    
    let targetPx = x * canvas.width;
    let targetPy = y * canvas.height;
    let iconSize = Math.max(canvas.width, canvas.height) * 0.1;
    position.style.width = iconSize + "px";
    position.style.height = iconSize + "px";
    if (instant) {
        // 即座に移動
        position.style.left = (targetPx - iconSize/2) + "px";
        position.style.top = (targetPy - iconSize/2) + "px";
        if (callback) callback();
        return;
    }
    
    // 現在の位置を取得
    const currentLeft = parseFloat(position.style.left) || 0;
    const currentTop = parseFloat(position.style.top) || 0;
    const currentPx = currentLeft + iconSize/2;
    const currentPy = currentTop + iconSize/2;
    
    // spaceの経路を取得して移動パスを計算
    const movePath = calculateMovePath(currentPx/canvas.width, currentPy/canvas.height, x, y);
    
    // スムーズに移動するアニメーション
    animatePositionMovement(position, movePath, iconSize, canvas, callback);
}

function calculateMovePath(startX, startY, endX, endY) {
    if (!current_space || current_space.length === 0) {
        // spaceが無い場合は直線移動
        return [{x: startX, y: startY}, {x: endX, y: endY}];
    }
    
    // 現在位置に最も近いspaceを見つける
    let startSpaceIndex = findNearestSpaceIndex(startX, startY);
    let endSpaceIndex = findNearestSpaceIndex(endX, endY);
    
    if (startSpaceIndex === endSpaceIndex) {
        // 同じspace内なら直線移動
        return [{x: startX, y: startY}, {x: endX, y: endY}];
    }
    
    // spaceの経路に沿った移動パスを生成
    const path = [{x: startX, y: startY}];
    
    // space間の経路を辿る
    let currentIndex = startSpaceIndex;
    const visited = new Set();
    
    while (currentIndex !== endSpaceIndex && !visited.has(currentIndex)) {
        visited.add(currentIndex);
        path.push({x: current_space[currentIndex].x, y: current_space[currentIndex].y});
        
        // 次のspaceに移動（順序通りに辿る）
        if (endSpaceIndex > currentIndex) {
            currentIndex++;
        } else {
            currentIndex--;
        }
        
        // ループモードの場合の処理
        if (currentIndex >= current_space.length) {
            currentIndex = 0;
        } else if (currentIndex < 0) {
            currentIndex = current_space.length - 1;
        }
    }
    
    // 最終目的地を追加
    if (currentIndex === endSpaceIndex) {
        path.push({x: current_space[endSpaceIndex].x, y: current_space[endSpaceIndex].y});
    }
    path.push({x: endX, y: endY});
    
    return path;
}

function findNearestSpaceIndex(x, y) {
    if (!current_space || current_space.length === 0) return 0;
    
    let minDistance = Infinity;
    let nearestIndex = 0;
    
    for (let i = 0; i < current_space.length; i++) {
        const dx = current_space[i].x - x;
        const dy = current_space[i].y - y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        if (distance < minDistance) {
            minDistance = distance;
            nearestIndex = i;
        }
    }
    
    return nearestIndex;
}

function animatePositionMovement(position, path, iconSize, canvas, callback = null) {
    if (path.length < 2) {
        if (callback) callback();
        return;
    }
    
    let currentPathIndex = 0;
    let progress = 0;
    const moveSpeed = isSpeedMode ? 0.15 : 0.02; // 移動速度（0-1の値、小さいほど遅い）
    
    function animate() {
        if (currentPathIndex >= path.length - 1) {
            // アニメーション完了
            const finalPos = path[path.length - 1];
            const finalPx = finalPos.x * canvas.width;
            const finalPy = finalPos.y * canvas.height;
            position.style.left = (finalPx - iconSize/2) + "px";
            position.style.top = (finalPy - iconSize/2) + "px";
            if (callback) callback(); // アニメーション完了時にコールバック実行
            return;
        }
        
        const currentPoint = path[currentPathIndex];
        const nextPoint = path[currentPathIndex + 1];
        
        // 現在の座標を計算（線形補間）
        const currentPx = (currentPoint.x + (nextPoint.x - currentPoint.x) * progress) * canvas.width;
        const currentPy = (currentPoint.y + (nextPoint.y - currentPoint.y) * progress) * canvas.height;
        
        position.style.left = (currentPx - iconSize/2) + "px";
        position.style.top = (currentPy - iconSize/2) + "px";
        
        progress += moveSpeed;
        
        if (progress >= 1) {
            // 次のセグメントに移動
            progress = 0;
            currentPathIndex++;
        }
        
        requestAnimationFrame(animate);
    }
    
    animate();
}

function nextField() {
    const difficulty = document.getElementById("next-difficulty-select").value || null;
    emit("next_field", {difficulty: difficulty, force: forceNextDifficulty});
}

function selectDelete() {
    const space_id = document.getElementById("selected-space-id").innerText;
    const field_id = document.getElementById("selected-field-id").innerText;
    emit("delete_space", {"space_id": space_id, "field_id": field_id});
    document.getElementById("selected").style.display = "none";
    selectReset();
}

function selectEventChange() {
    const space_id = document.getElementById("selected-space-id").innerText;
    const field_id = document.getElementById("selected-field-id").innerText;
    const event = parseInt(document.getElementById("event-input").value) || 0;
    emit("set_space_event", {"space_id": space_id, "field_id": field_id, "event": event});
    selectReset();
}

function selectReset() {
    document.getElementById("selected").style.display = "none";
    document.getElementById("event-input").value = "";
    document.getElementById("selected-space-id").innerText = "None";
    document.getElementById("selected-field-id").innerText = "None";
    document.getElementById("selected-x").innerText = "None";
    document.getElementById("selected-y").innerText = "None";
}

function loadField(field) {
    background = "static/img/" + field.background || "static/img/background.png";
    BACKGROUND_IMG.src = background;
    document.getElementById("field-id").innerText = "Field ID: " + field.field_id + " (" + field.name + ")";
    document.getElementById("loop-mode").checked = field.loop_mode;
    // マップ情報を更新
    updateMapInfo(field.name);
}

function loadSpaces(space) {
    current_space = space;  
    document.getElementById("spaces-container").innerHTML = "";
    if (!space) return;
    const loopMode = document.getElementById("loop-mode").checked;
    const canvas = document.getElementById("line-pos");
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    const img = new Image();
    img.src = background;
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    let first_x = null;
    let first_y = null;
    let prv_px = null;
    let prv_py = null;
    let isFirst = true;
    for (let data of space) {
        let img = document.createElement("img");
        img.className = "space";
        img.id = "space-" + data.space_id;
        let px = data.x * canvas.width;
        let py = data.y * canvas.height;
        let event = data.event || 0;
        let iconSizeWidth = canvas.width * 0.00025 * 1.1;
        let iconSizeHeight = canvas.height * 0.0005 * 1.1;
        let iconSize = Math.max(canvas.width, canvas.height) * 0.07;
        img.src = eventSpaces[event];
        img.style.width = img.width * iconSizeWidth + "px";
        img.style.height = img.height * iconSizeHeight + "px";
        img.style.left = (px - iconSize/2) + "px";
        img.style.top = (py - iconSize/2) + "px";
        img.style.position = "absolute";
        img.style.cursor = viewMode ? "default" : "move";
        
        
        // ドラッグアンドドロップ機能を追加
        if (!viewMode) {
            makeDraggable(img, data.space_id, data.field_id, canvas);
        }
        
        (function(space_id, field_id, imgEl) {
            imgEl.onclick = function(ev) {
                if (viewMode) {
                    return;
                }
                ev.stopPropagation();
                document.getElementById("selected-space-id").innerText = space_id;
                document.getElementById("selected-field-id").innerText = field_id;
                document.getElementById("selected-x").innerText = data.x;
                document.getElementById("selected-y").innerText = data.y;
                document.getElementById("event-input").value = event;
                document.getElementById("selected").style.display = "block";
            };
        })(data.space_id, data.field_id, img);
        if (prv_px !== null && prv_py !== null) {
            line(context, prv_px, prv_py, px, py, 4, 'white');
        }
        prv_px = px;
        prv_py = py;
        if (isFirst) {
            first_x = px;
            first_y = py;
            isFirst = false;
        }
        document.getElementById("spaces-container").appendChild(img);
    }
    if (loopMode && prv_px !== null && prv_py !== null && first_x !== null && first_y !== null) {
        line(context, prv_px, prv_py, first_x, first_y, 4, 'white');
    }
}

function line(fig,x1,y1,x2,y2,thick,color) {
    fig.beginPath();            // 新しいパスを作成
    fig.lineWidth = thick;      // 線の太さ
    fig.strokeStyle = color;    // 線の色
    fig.moveTo(x1,y1);          // 線の開始座標
    fig.lineTo(x2,y2);          // 線の終了座標
    fig.stroke();               // 輪郭を描画
}

function addSpace(event) {
    if (viewMode) {
        return;
    }
    if (!addMode) {
        return;
    }
    const canvas = document.getElementById("line-pos");
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) / canvas.width;
    const y = (event.clientY - rect.top) / canvas.height;
    emit("add_space", {"x": x, "y": y});
    /*
    $.ajax({
        type: "POST",
        url: DOMAIN+"/dice/add/space",
        data: JSON.stringify({ x: x, y: y }),
        contentType: "application/json",
        success: function(response) {
            loadSpaces(response);
        }
    });*/
}

function sendDiceText(move, duration = 5000) {
    sendDiceMessage(move, duration);
}

async function movePositionButton(event) {
    const move = document.getElementById("move-input").value;
    if (!move) return;
    //sendDiceMessage(move, 1000);
    emit("send_dice_message", {"move": move, "duration": 1000});
    await sleep(1000);
    movePosition(move);
    console.log("[movePositionButton] move:", move);
}

function movePosition(move) {
    const difficulty = document.getElementById("next-difficulty-select").value || null;
    console.log("[movePosition] move:", move, " difficulty:", difficulty, " forceNextDifficulty:", forceNextDifficulty);
    emit("add_current_position", {"move": move, "difficulty": difficulty, "force": forceNextDifficulty});
}

function setDifficulty() {
    const difficulty = document.getElementById("difficulty-input").value;
    if (!difficulty) return;
    emit("set_difficulty", {"difficulty": difficulty});
}

function toggleForceNextDifficulty() {
    const checkbox = document.getElementById("force-next-difficulty-checkbox");
    forceNextDifficulty = checkbox.checked;
    console.log("[toggleForceNextDifficulty] ", forceNextDifficulty);
    fastDifficultyCheck();
}

// fast-controls用の関数
async function fastMovePosition() {
    const input = document.getElementById("fast-move-input");
    const move = parseInt(input.value);
    if (!move || (move < 1 || move > 6) && fastMoveUnlimited === false) {
        sendText("<span style='color: #FF1744;'>1~6の数字を入力してください</span>", 2000);
        return;
    }
    console.log("[fastMovePosition] move:", move, " fastMoveUnlimited:", fastMoveUnlimited);
    
    // 移動実行
    let time = isSpeedMode ? 1000 : 2000;
    emit("send_dice_message", {"move": move, "duration": time});
    await sleep(time);
    movePosition(move);

    // 入力欄をクリア
    input.value = "";
}

function getNextDifficulty(difficulty) {
    document.getElementById("next-difficulty-select").value = difficulty;
    document.getElementById("fast-difficulty-select").value = difficulty;
    isExistNextDifficulty();
    fastDifficultyCheck();
}

function fastDifficultyCheck() {
    const select = document.getElementById("fast-difficulty-select");
    const difficulty = select.value;
    
    // main-controlsの値も同期
    const mainSelect = document.getElementById("next-difficulty-select");
    if (mainSelect) {
        mainSelect.value = difficulty;
    }
    
    // 存在チェック（WebSocket経由）
    emit("check_next_difficulty", { difficulty: difficulty });
}

function handleCheckNextDifficulty(response) {
    const difficulty = response.difficulty;
    const statusEl = document.getElementById("fast-difficulty-status");
    if (response.exist) {
        statusEl.innerHTML = `<span style='color: #76FF03;'>✓ 難易度:${difficultyLevels[difficulty]}は存在します。(次のマップ: ${response.field_name})</span>`;
    } else {
        let addMsg = "";
        if (!forceNextDifficulty && response.max_difficulty !== null) {
            addMsg = "<br><span style='color: #1774ffff;'>強制的に次の最高難易度に移動します。</span>";
        }
        statusEl.innerHTML = `<span style='color: #FF1744;'>✗ この難易度は存在しません。(次のマップ: ${response.field_name} | 次のマップの最高難易度: ${difficultyLevels[response.max_difficulty]})</span>${addMsg}`;
    }
}

function handleCheckNextDifficultyMain(response) {
    const difficulty = response.difficulty;
    let text = response.exist ? "<span style='color: green;'>次の難易度は存在します。難易度ID: " + difficulty + "</span>" : "<span style='color: red;'>次の難易度は存在しません。難易度ID: " + difficulty + "</span>";
    text += "<br>(次のフィールド: " + response.field_name + " [ID: " + response.next_field_id + "]) 次のマップの最高難易度: " + (response.max_difficulty !== null ? difficultyLevels[response.max_difficulty] : "なし") + ")";
    document.getElementById("next-difficulty-text").innerHTML = text;
}

function toggleSpeedMode() {
    const checkbox = document.getElementById("fast-speed-mode");
    const isSpeedModeValue = checkbox.checked;
    
    // WebSocketで全クライアントに同期
    emit("set_speed_mode", { speed_mode: isSpeedModeValue });
}

function setSpeedMode(value) {
    const checkbox = document.getElementById("fast-speed-mode");
    if (checkbox) {
        checkbox.checked = value;
    }
    isSpeedMode = value;
}

function getDifficulty() {
    emit("get_difficulty", {});
}

function setDifficultyText(difficulty) {
    document.getElementById("difficulty").innerText = "Difficulty: " + difficulty;
    document.getElementById("current-difficulty-status").innerHTML = "<span style='color: #f36dffff;'>現在の難易度: " + difficultyLevels[difficulty] + "</span>";
}

function toggleFastMoveUnlimited() {
    const checkbox = document.getElementById("fast-move-unlimited");
    fastMoveUnlimited = checkbox.checked;
    console.log("[toggleFastMoveUnlimited] ", fastMoveUnlimited);
}

function toggleLoopMode() {
    const loopMode = document.getElementById("loop-mode").checked;
    emit("set_field_loop", {"loop_mode": loopMode});
    /*
    $.ajax({
        type: "POST",
        url: DOMAIN+"/dice/set/field/loop",
        data: JSON.stringify({ loop_mode: loopMode }),
        contentType: "application/json",
        success: function(response) {
            loadSpaces(current_space);
        }
    });*/
}

function getLoopMode() {
    emit("get_field_loop", {});
}

function setNextDifficulty(difficulty) {
    document.getElementById("next-difficulty-select").value = difficulty;
    isExistNextDifficulty();
    fastDifficultyCheck();
    setDifficultyText(difficulty);
}

function isExistNextDifficulty() {
    const difficulty = document.getElementById("next-difficulty-select").value;
    emit("check_next_difficulty", { difficulty: difficulty });
}



function sendResultDiceRoll() {
    const dice_result = Math.floor(Math.random() * 6) + 1;
    emit("dice_roll", {"result": dice_result});
}

function showMainControls() {
    document.getElementById("main-controls").style.display = "block";
    document.getElementById("show-main-controls-button").style.display = "none";
}

function showMainMapSync() {
    emit("sync_main_map", {"show": true, "clear": clear});
}

function hideMainMapSync() {
    emit("sync_main_map", {"show": false});
}

function setField() {
    const field_id = document.getElementById("field-input").value;
    emit("set_field", {"field_id": field_id});
}

function sendClearFlag() {
    let inputClear = document.getElementById("clear-input").value;
    emit("set_clear_flag", {"clear": inputClear});
}

function setClearFlag(flag) {
    clear = flag;
    updateClearRewards(clear);
    document.getElementById("clear-text").innerText = flag;
}

function getClearFlag(flag) {
    console.log("[getClearFlag] ", flag);
    clear = flag;
    updateClearRewards(clear);
    document.getElementById("clear-text").innerText = flag;
}

function toggleAddMode() {
    const checkbox = document.getElementById("add-mode");
    addMode = checkbox.checked;
    console.log("[toggleAddMode] ", addMode);
}

function toggleHideUI() {
    const checkbox = document.getElementById("hide-UI");
    const hideUI = checkbox.checked;
    const uiElements = document.getElementById("ui-container");
    uiElements.style.display = hideUI ? "none" : "block";
    console.log("[toggleHideUI] ", hideUI);
}

// ドラッグアンドドロップ機能
function makeDraggable(element, spaceId, fieldId, canvas) {
    
    let isDragging = false;
    let startX, startY;
    let initialLeft, initialTop;
    
    element.addEventListener('mousedown', function(e) {
        if (!addMode) return;
        // クリックイベントとの競合を避けるため、右クリックまたはCtrl+クリックでドラッグ開始
        if (e.button !== 0 && !e.ctrlKey) return;
        
        isDragging = true;
        startX = e.clientX;
        startY = e.clientY;
        initialLeft = parseFloat(element.style.left);
        initialTop = parseFloat(element.style.top);
        
        element.style.zIndex = "1000";
        element.style.opacity = "0.7";
        
        e.preventDefault();
        e.stopPropagation();
    });
    
    document.addEventListener('mousemove', function(e) {
        if (!addMode) return;
        if (!isDragging) return;
        
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        
        element.style.left = (initialLeft + dx) + "px";
        element.style.top = (initialTop + dy) + "px";
        
        e.preventDefault();
    });
    
    document.addEventListener('mouseup', function(e) {
        if (!addMode) return;
        if (!isDragging) return;
        
        isDragging = false;
        element.style.zIndex = "";
        element.style.opacity = "1";
        
        // 新しい位置を計算（0-1の範囲に正規化）
        const rect = canvas.getBoundingClientRect();
        const iconSize = parseFloat(element.style.width);
        const centerX = parseFloat(element.style.left) + iconSize / 2;
        const centerY = parseFloat(element.style.top) + iconSize / 2;
        
        const newX = centerX / canvas.width;
        const newY = centerY / canvas.height;
        
        // 範囲チェック（0-1の範囲内に制限）
        const clampedX = Math.max(0, Math.min(1, newX));
        const clampedY = Math.max(0, Math.min(1, newY));
        console.log(`[makeDraggable] Moved space_id:${spaceId} to (${clampedX}, ${clampedY})`);
        
        // サーバーに位置更新を送信
        emit("update_space_position", {
            space_id: spaceId,
            field_id: fieldId,
            x: clampedX,
            y: clampedY
        });
        
        e.preventDefault();
    });
}

// DB管理機能
function downloadDatabase() {
    window.location.href = DOMAIN + "/api/db/download";
    showDbStatus("DBのダウンロードを開始しました", "info");
}

async function uploadDatabase() {
    const fileInput = document.getElementById("db-upload-input");
    const file = fileInput.files[0];
    
    if (!file) {
        alert("DBファイルを選択してください");
        return;
    }
    
    if (!confirm("DBをアップロードしますか？現在のDBはバックアップされます。")) {
        return;
    }
    
    const formData = new FormData();
    formData.append("file", file);
    
    try {
        showDbStatus("DBをアップロード中...", "info");
        const response = await fetch(DOMAIN + "/api/db/upload", {
            method: "POST",
            body: formData
        });
        
        const result = await response.json();
        
        if (result.success) {
            showDbStatus("✅ " + result.message, "success");
            fileInput.value = ""; // ファイル選択をクリア
        } else {
            showDbStatus("❌ エラー: " + (result.error || "不明なエラー"), "error");
        }
    } catch (error) {
        showDbStatus("❌ アップロードエラー: " + error.message, "error");
        console.error("Upload error:", error);
    }
}

async function reloadDatabase() {
    if (!confirm("DBをリロードしますか？アップロードしたDBが適用されます。")) {
        return;
    }
    
    try {
        showDbStatus("DBをリロード中...", "info");
        const response = await fetch(DOMAIN + "/api/db/reload", {
            method: "POST"
        });
        
        const result = await response.json();
        
        if (result.success) {
            showDbStatus("✅ " + result.message + " ページをリロードしてください。", "success");
            // 自動的にページをリロード
            setTimeout(() => {
                location.reload();
            }, 2000);
        } else {
            showDbStatus("❌ エラー: " + (result.error || "不明なエラー"), "error");
        }
    } catch (error) {
        showDbStatus("❌ リロードエラー: " + error.message, "error");
        console.error("Reload error:", error);
    }
}

function showDbStatus(message, type) {
    const statusElement = document.getElementById("db-status");
    if (!statusElement) return;
    
    statusElement.textContent = message;
    statusElement.style.display = "block";
    
    // タイプに応じて色を変更
    if (type === "success") {
        statusElement.style.background = "rgba(0, 255, 0, 0.2)";
        statusElement.style.color = "#00ff00";
    } else if (type === "error") {
        statusElement.style.background = "rgba(255, 0, 0, 0.2)";
        statusElement.style.color = "#ff4444";
    } else {
        statusElement.style.background = "rgba(255, 215, 0, 0.2)";
        statusElement.style.color = "#FFD700";
    }
    
    // 5秒後に自動で非表示
    setTimeout(() => {
        statusElement.style.display = "none";
    }, 5000);
}

// 報酬管理機能
function loadCurrentReward() {
    const clearSelect = document.getElementById("reward-clear-select");
    const textInput = document.getElementById("reward-text-input");
    
    if (!clearSelect || !textInput) return;
    
    const clear = parseInt(clearSelect.value);
    
    // 現在の報酬データを取得してテキストエリアに表示
    if (clear_rewards && clear_rewards[clear]) {
        textInput.value = clear_rewards[clear];
    } else {
        textInput.value = "";
    }
}

function saveReward() {
    const clearSelect = document.getElementById("reward-clear-select");
    const textInput = document.getElementById("reward-text-input");
    
    if (!clearSelect || !textInput) return;
    
    const clear = parseInt(clearSelect.value);
    const text = textInput.value.trim();
    
    if (!text) {
        showRewardStatus("報酬テキストを入力してください", "error");
        return;
    }
    
    // WebSocket経由で保存（全クライアントに同期される）
    emit("set_reward", { clear: clear, text: text });
    showRewardStatus("✅ 報酬を保存しました（全クライアントに同期中...）", "success");
    
    // 入力欄をクリア
    textInput.value = "";
}

function showRewardStatus(message, type) {
    const statusElement = document.getElementById("reward-status");
    if (!statusElement) return;
    
    statusElement.textContent = message;
    statusElement.style.display = "block";
    
    // タイプに応じて色を変更
    if (type === "success") {
        statusElement.style.background = "rgba(0, 255, 0, 0.2)";
        statusElement.style.color = "#00ff00";
    } else if (type === "error") {
        statusElement.style.background = "rgba(255, 0, 0, 0.2)";
        statusElement.style.color = "#ff4444";
    } else {
        statusElement.style.background = "rgba(255, 215, 0, 0.2)";
        statusElement.style.color = "#FFD700";
    }
    
    // 5秒後に自動で非表示
    setTimeout(() => {
        statusElement.style.display = "none";
    }, 5000);
}
