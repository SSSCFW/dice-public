var DOMAIN = window.location.origin;

const sleep = (time) => new Promise((resolve) => setTimeout(resolve, time));

var eventSpaces = {
    0: "static/img/space.png",
    1: "static/img/space_m1.png",
    2: "static/img/space_m2.png",
    3: "static/img/space_m3.png",
    4: "static/img/space_m4.png",
    5: "static/img/space_m5.png",
    6: "static/img/space_m6.png",
    7: "static/img/space_p1.png",
    8: "static/img/space_p2.png",
    9: "static/img/space_p3.png",
    10: "static/img/space_p4.png",
    11: "static/img/space_p5.png",
    12: "static/img/space_p6.png",
    13: "static/img/space2.png", // お菓子マス
    14: "static/img/space3.png", // ラスボスマス
    15: "static/img/space4.png", // ハプニングマス
    16: "static/img/space_start.png", // スタートマス
    17: "static/img/space_goal.png", // ゴールマス
    18: "static/img/space.png", // お菓子取得後マス
};

var difficultyLevels = {
    0: "イージー",
    1: "ノーマル",
    2: "ハード",
    3: "超ハード"
};

// 報酬データ（DBから取得して上書きされる）
var clear_rewards = {
    1: "8等 ？？？？？？？？？？？<br>7等 ？？？？？？？？？？？",
    2: "6等 ？？？？？？？？？？？<br>5等 ？？？？？？？？？？？",
    3: "4等 ？？？？？？？？？？？",
    4: "3等 ？？？？？？？？？？？",
    5: "2等 ？？？？？？？？？？？",
    6: "1等 ？？？？？？？？？？？"
};