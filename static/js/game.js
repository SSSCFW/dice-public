
// サイコロ振り関数
function diceRoll(dice_result) {
    return new Promise((resolve) => {
        // 結果の乱数を先に決定
        const result = dice_result || Math.floor(Math.random() * 6) + 1;

        // 背景オーバーレイを作成
        const overlay = document.createElement('div');
        overlay.className = 'dice-overlay';
        document.body.appendChild(overlay);
        
        // サイコロコンテナを作成
        const diceContainer = document.createElement('div');
        diceContainer.className = 'dice-container';
        
        // サイコロを作成
        const dice = document.createElement('div');
        dice.className = 'dice';
        
        // サイコロの各面を作成
        for (let i = 1; i <= 6; i++) {
            const face = document.createElement('div');
            face.className = `dice-face face-${i}`;
            
            // ドットを追加
            for (let j = 0; j < i; j++) {
                const dot = document.createElement('div');
                dot.className = 'dice-dot';
                face.appendChild(dot);
            }
            
            dice.appendChild(face);
        }
        
        diceContainer.appendChild(dice);
        document.body.appendChild(diceContainer);
        
        // アニメーション終了後に結果を返す
        setTimeout(() => {
            // 結果に応じてサイコロの最終回転を調整
            const finalRotations = {
                1: 'rotateX(0deg) rotateY(0deg)',
                2: 'rotateX(0deg) rotateY(-90deg)',
                3: 'rotateX(0deg) rotateY(180deg)',
                4: 'rotateX(0deg) rotateY(90deg)',
                5: 'rotateX(-90deg) rotateY(0deg)',
                6: 'rotateX(90deg) rotateY(0deg)'
            };
            
            dice.style.transform = finalRotations[result];
            dice.style.animation = 'none';
            
            // 結果表示後、少し待ってからサイコロとオーバーレイを削除
            setTimeout(() => {
                // フェードアウトアニメーション
                overlay.style.animation = 'overlayFadeOut 0.3s ease-in';
                setTimeout(() => {
                    document.body.removeChild(diceContainer);
                    document.body.removeChild(overlay);
                    resolve(result);
                }, 300);
            }, 1000);
        }, 2000); // アニメーション時間と同じ
    });
}

async function resultDiceRoll(dice_result=null, roll=false) {
    const result = await diceRoll(dice_result);
    const time = 2000;
    sendDiceMessage(result, time);
    await sleep(time);
    if (!roll) return;
    movePosition(result);
}

function sendDiceMessage(result, duration = 2000) {
    let addText = "";
    if (last_space_dice !== null && last_space_dice !== undefined && last_space_dice != 0) {
        console.log("Last space dice:", last_space_dice);
        console.log("Current dice result:", result);
        if (result == last_space_dice) {
            addText = "<br> <span style=\"color: yellow;\">ゴール成功！</span>";
        } else {
            addText = "<br> <span style=\"color: red;\">ゴール失敗で戻る。。。 </span>";
        }
        setLastSpaceDiceRoll(null);
    }
    if (happening_active) {
        happening_active = false;
        setHappeningInfo();
        if (result >= 4) {
            addText = "<br> <span style=\"color: red;\">残念！10マス後退になってしまった。。。</span>"
        } else {
            addText = "<br> <span style=\"color: green;\">素晴らしい！10マス前進！！</span>"
        }
    }
    if (result > 0) {
        sendText(`サイコロの出た目は <span style="color: yellow;">${result}</span> です！${addText}`, duration);
    } else {
        sendText(`デバッグ用 <span style="color: yellow;">${result}</span>移動<br>移動に間違いがあったか、テストで実行されました。${addText}`, duration);
    }
}

// アナウンステキストボックス
function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function sendText(text, duration = 5000) {
    const GAME_INFO = document.getElementById("game-info");
    const rpgTextbox = document.createElement("div");
    rpgTextbox.className = "rpg-textbox";
    rpgTextbox.style.position = "absolute";
    rpgTextbox.style.width = "100%";
    rpgTextbox.innerHTML = `
        <div class="rpg-textbox-name">アナウンス</div>
        <div class="rpg-textbox-content">
            ${text}
        </div>
        <div class="rpg-textbox-progress">
            <div class="rpg-textbox-progress-bar" style="width: 100%;"></div>
        </div>
        <div class="rpg-textbox-arrow"></div>
    `;
    GAME_INFO.appendChild(rpgTextbox);
    
    const progressBar = rpgTextbox.querySelector('.rpg-textbox-progress-bar');
    const startTime = Date.now();
    
    const updateProgress = () => {
        const elapsed = Date.now() - startTime;
        const remaining = Math.max(0, duration - elapsed);
        const percentage = (remaining / duration) * 100;
        
        progressBar.style.width = percentage + '%';
        
        if (remaining > 0) {
            requestAnimationFrame(updateProgress);
        }
    };
    
    updateProgress();
    
    setTimeout(() => {
        if (GAME_INFO.contains(rpgTextbox)) {
            GAME_INFO.removeChild(rpgTextbox);
        }
    }, duration);
}

function showMainMap(clear) { // 引数: どこのマップまでクリアしたか
    console.log("[showMainMap] clear: ", clear);
    document.getElementById("field_main_map").style.display = "block";
    document.getElementById("field-container").style.display = "none";
    
    // マップ情報を非表示
    const mapInfoOverlay = document.getElementById("map-info-overlay");
    if (mapInfoOverlay) {
        mapInfoOverlay.style.display = "none";
    }
    
    // クリア報酬を表示
    updateClearRewards(clear);
    const clearRewardsOverlay = document.getElementById("clear-rewards-overlay");
    if (clearRewardsOverlay) {
        clearRewardsOverlay.style.display = "none";
    }
    
    // スタッフロール制御
    hideStaffRoll();
    
    window.dispatchEvent(new Event('resize'));
}

function hideMainMap() {
    document.getElementById("field_main_map").style.display = "none";
    document.getElementById("field-container").style.display = "block";
    
    // マップ情報を再表示
    const mapInfoOverlay = document.getElementById("map-info-overlay");
    if (mapInfoOverlay) {
        mapInfoOverlay.style.display = "flex";
    }

    updateClearRewards(clear);
    
    // スタッフロールを非表示
    
    
    window.dispatchEvent(new Event('resize'));
}

// マップ情報更新
function updateMapInfo(fieldName) {
    const mapNameElement = document.getElementById("current-map-name");
    if (mapNameElement && fieldName) {
        mapNameElement.textContent = `📍 ${fieldName}`;
        mapNameElement.style.display = "block";
    }
}

// ラスボスマス出目表示更新
function setLastSpaceDiceRoll(dice) {
    last_space_dice = dice;
    const bossDiceElement = document.getElementById("boss-dice-info");
    
    if (bossDiceElement) {
        if (dice !== null && dice !== undefined && dice != 0) {
            bossDiceElement.innerHTML = `🎲 ラスボス突破出目: <span style="color: #FFD700;">${dice}</span>`;
            bossDiceElement.style.display = "flex";
        } else {
            bossDiceElement.style.display = "none";
        }
    }
}

// ハプニングマス情報表示
function setHappeningInfo() {
    const bossDiceElement = document.getElementById("boss-dice-info");
    
    if (bossDiceElement) {
        if (happening_active) {
            bossDiceElement.innerHTML = `⚡ ハプニング発生中！<br><span style="font-size: 0.85em;">1~3: <span style="color: #00FF00;">+10マス</span> / 4~6: <span style="color: #FF4444;">-10マス</span></span>`;
            bossDiceElement.style.display = "flex";
        } else {
            bossDiceElement.style.display = "none";
        }

    }
}

// イベント情報をクリア
function clearEventInfo() {
    const bossDiceElement = document.getElementById("boss-dice-info");
    
    if (bossDiceElement) {
        bossDiceElement.style.display = "none";
    }
    last_space_dice = null;
}

// カスタムメッセージ表示
function showCustomMessage() {
    const messageInput = document.getElementById("custom-message-input");
    const message = messageInput.value.trim();
    
    if (!message) {
        alert("メッセージを入力してください。");
        return;
    }
    
    emit("show_custom_message", { message: message });
}

// カスタムメッセージ非表示
function hideCustomMessage() {
    emit("hide_custom_message", {});
}

// カスタムメッセージを画面に表示
function displayCustomMessage(message) {
    const customMessageElement = document.getElementById("custom-message-display");
    
    if (customMessageElement) {
        if (message && message.trim() !== "") {
            customMessageElement.textContent = message;
            customMessageElement.style.display = "block";
        } else {
            customMessageElement.style.display = "none";
        }
    }
}

// カスタムメッセージを非表示
function clearCustomMessage() {
    const customMessageElement = document.getElementById("custom-message-display");
    
    if (customMessageElement) {
        customMessageElement.style.display = "none";
    }
}

// クリア報酬表示更新
function updateClearRewards(clearLevel) {
    const clearRewardsOverlay = document.getElementById("clear-rewards-overlay");
    if (clearLevel === 6) {
        showStaffRoll();
    } else {
        hideStaffRoll();
    }
    
    if (!clearRewardsOverlay) return;
    
    // clearLevelが0以下の場合は非表示
    if (clearLevel === null || clearLevel === undefined || clearLevel <= 0) {
        clearRewardsOverlay.style.display = "none";
        return;
    }
    clearRewardsOverlay.style.display = "absolute";
    
    // 報酬リストを生成 (現在のclearLevelから0まで降順)
    let rewardsHTML = '<div class="clear-reward-header">🏆 クリア報酬 🏆</div>';
    
    for (let i = clearLevel; i >= 0; i--) {
        const reward = clear_rewards[i];
        if (reward) {
            const isCurrent = (i === clearLevel);
            const itemClass = isCurrent ? 'clear-reward-item current' : 'clear-reward-item';
            //const icon = isCurrent ? '⭐' : '✓';
            const icon = "✓";

            rewardsHTML += `
                <div class="${itemClass}">
                    <span class="reward-icon">${icon}</span>
                    <span class="reward-text">${reward}</span>
                </div>
            `;
        }
    }
    
    clearRewardsOverlay.innerHTML = rewardsHTML;
    clearRewardsOverlay.style.display = "flex";
}

// スタッフロール表示
function showStaffRoll() {
    const staffRollElement = document.getElementById("staff-roll");
    
    if (!staffRollElement) return;
    
    // スタッフロールのHTML生成
    const staffRollHTML = `
        <div class="staff-roll-content">
            <div class="staff-roll-title">STAFF</div>
            
            <div class="staff-roll-section">
                <div class="staff-roll-role">Programmer</div>
                <div class="staff-roll-name">名前1</div>
            </div>
            
            <div class="staff-roll-section">
                <div class="staff-roll-role">Artist</div>
                <div class="staff-roll-name">名前2</div>
            </div>
            
            <div class="staff-roll-thanks">Thank you for playing!</div>
        </div>
    `;
    
    staffRollElement.innerHTML = staffRollHTML;
    staffRollElement.style.display = "block";
}

// スタッフロール非表示
function hideStaffRoll() {
    const staffRollElement = document.getElementById("staff-roll");
    
    if (!staffRollElement) return;
    
    staffRollElement.style.display = "none";
    staffRollElement.innerHTML = "";
}
