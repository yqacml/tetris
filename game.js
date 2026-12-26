(function () {
  "use strict";

  var COLS = 10;
  var VISIBLE_ROWS = 20;
  var HIDDEN_ROWS = 2;
  var TOTAL_ROWS = VISIBLE_ROWS + HIDDEN_ROWS; // 22

  var BOARD_CELL = 30;
  var BOARD_WIDTH = COLS * BOARD_CELL; // 300
  var BOARD_HEIGHT = VISIBLE_ROWS * BOARD_CELL; // 600
  var HOLD_WIDTH = 120;
  var HOLD_HEIGHT = 84;
  var NEXT_WIDTH = 120;
  var NEXT_HEIGHT = 252;

  var HIGH_SCORE_KEY = "tetris_high_score";
  var LINE_CLEAR_DURATION = 220;
  var LOCK_DELAY_MS = 500;
  var MAX_LOCK_RESETS = 15;
  var DAS_MS = 150;
  var ARR_MS = 45;
  var SOFT_DROP_MS = 40;

  var PIECE_TYPES = ["I", "O", "T", "S", "Z", "J", "L"];

  var PIECE_COLORS = {
    I: "#00e5ff",
    O: "#ffd500",
    T: "#b347ff",
    S: "#00e676",
    Z: "#ff3d5a",
    J: "#3d7bff",
    L: "#ff9100"
  };

  // Canonical SRS spawn-state matrices
  var SHAPES = {
    I: [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0]
    ],
    O: [
      [1, 1],
      [1, 1]
    ],
    T: [
      [0, 1, 0],
      [1, 1, 1],
      [0, 0, 0]
    ],
    S: [
      [0, 1, 1],
      [1, 1, 0],
      [0, 0, 0]
    ],
    Z: [
      [1, 1, 0],
      [0, 1, 1],
      [0, 0, 0]
    ],
    J: [
      [1, 0, 0],
      [1, 1, 1],
      [0, 0, 0]
    ],
    L: [
      [0, 0, 1],
      [1, 1, 1],
      [0, 0, 0]
    ]
  };

  // Standard SRS wall kick tables (Y-up coordinates; Y is negated when applied to canvas row indices)
  var KICKS_JLSTZ = {
    "0>1": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    "1>0": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    "1>2": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    "2>1": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    "2>3": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    "3>2": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    "3>0": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    "0>3": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]]
  };

  var KICKS_I = {
    "0>1": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    "1>0": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    "1>2": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
    "2>1": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    "2>3": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    "3>2": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    "3>0": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    "0>3": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]]
  };

  var LINE_SCORES = [0, 100, 300, 500, 800];

  var audio = window.TetrisAudio || {
    isMuted: function () { return true; },
    toggleMute: function () { return true; },
    unlock: function () {},
    move: function () {},
    rotate: function () {},
    softDrop: function () {},
    hardDrop: function () {},
    lock: function () {},
    hold: function () {},
    clear: function () {},
    levelUp: function () {},
    gameOver: function () {}
  };

  // DOM references
  var boardCanvas, holdCanvas, nextCanvas;
  var boardCtx, holdCtx, nextCtx;
  var boardWrapper, calloutEl;
  var overlayEl, overlayTitleEl, overlaySubtitleEl, overlayStatsEl;
  var btnOverlayPrimary, btnOverlayRestart;
  var btnTogglePause, btnRestart, btnSound, btnGhost;
  var scoreEl, highScoreEl, levelEl, linesEl, comboEl;

  // Game state
  var state = "idle"; // "idle" | "playing" | "paused" | "gameover"
  var board = [];
  var queue = [];
  var active = null; // { type, matrix, rot, x, y }
  var holdType = null;
  var canHold = true;
  var score = 0;
  var highScore = 0;
  var level = 1;
  var lines = 0;
  var combo = -1;
  var backToBackTetris = false;
  var showGhost = true;

  // Timers
  var dropTimer = 0;
  var lockTimer = 0;
  var lockResets = 0;
  var isGrounded = false;
  var clearingRows = [];
  var clearTimer = 0;
  var rafId = null;
  var lastTime = 0;
  var calloutTimer = null;

  // Input repeat state (DAS/ARR)
  var heldKeys = {
    left: false,
    right: false,
    down: false
  };
  var moveDir = 0; // -1 | 0 | 1
  var dasTimer = 0;
  var arrTimer = 0;
  var softDropTimer = 0;

  function loadHighScore() {
    try {
      var saved = parseInt(window.localStorage.getItem(HIGH_SCORE_KEY), 10);
      return Number.isFinite(saved) && saved > 0 ? saved : 0;
    } catch (e) {
      return 0;
    }
  }

  function saveHighScore(value) {
    try {
      window.localStorage.setItem(HIGH_SCORE_KEY, String(value));
    } catch (e) {
      // Ignore storage errors
    }
  }

  function createEmptyBoard() {
    var grid = [];
    for (var r = 0; r < TOTAL_ROWS; r++) {
      var row = [];
      for (var c = 0; c < COLS; c++) {
        row.push(null);
      }
      grid.push(row);
    }
    return grid;
  }

  function cloneMatrix(matrix) {
    return matrix.map(function (row) {
      return row.slice();
    });
  }

  function rotateMatrix(matrix, dir) {
    var n = matrix.length;
    var res = [];
    for (var r = 0; r < n; r++) {
      var row = [];
      for (var c = 0; c < n; c++) {
        row.push(0);
      }
      res.push(row);
    }
    for (var y = 0; y < n; y++) {
      for (var x = 0; x < n; x++) {
        if (dir === 1) {
          // Clockwise
          res[x][n - 1 - y] = matrix[y][x];
        } else {
          // Counter-clockwise
          res[n - 1 - x][y] = matrix[y][x];
        }
      }
    }
    return res;
  }

  function shuffle(arr) {
    var copy = arr.slice();
    for (var i = copy.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function ensureQueue() {
    while (queue.length < 7) {
      var bag = shuffle(PIECE_TYPES);
      for (var i = 0; i < bag.length; i++) {
        queue.push(bag[i]);
      }
    }
  }

  function getDropInterval() {
    return Math.max(60, Math.floor(800 * Math.pow(0.85, level - 1)));
  }

  function createPiece(type) {
    var matrix = cloneMatrix(SHAPES[type]);
    var spawnX = Math.floor((COLS - matrix[0].length) / 2);
    var spawnY = type === "I" ? 0 : 1; // Spawns just above visible top edge (row 2)
    return {
      type: type,
      matrix: matrix,
      rot: 0,
      x: spawnX,
      y: spawnY
    };
  }

  function collides(matrix, x, y) {
    var rows = matrix.length;
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < matrix[r].length; c++) {
        if (!matrix[r][c]) {
          continue;
        }
        var nx = x + c;
        var ny = y + r;
        if (nx < 0 || nx >= COLS || ny >= TOTAL_ROWS) {
          return true;
        }
        if (ny >= 0 && board[ny][nx] !== null) {
          return true;
        }
      }
    }
    return false;
  }

  function spawnNextPiece() {
    ensureQueue();
    var nextType = queue.shift();
    ensureQueue();
    active = createPiece(nextType);
    dropTimer = 0;
    lockTimer = 0;
    lockResets = 0;
    isGrounded = false;

    if (collides(active.matrix, active.x, active.y)) {
      triggerGameOver();
      return false;
    }
    // Check immediately if already resting on a stack
    isGrounded = collides(active.matrix, active.x, active.y + 1);
    return true;
  }

  function getGhostY() {
    if (!active) {
      return 0;
    }
    var y = active.y;
    while (!collides(active.matrix, active.x, y + 1)) {
      y++;
    }
    return y;
  }

  function updateGroundedState(resetLock) {
    if (!active) {
      return;
    }
    var nowGrounded = collides(active.matrix, active.x, active.y + 1);
    if (resetLock && isGrounded && lockResets < MAX_LOCK_RESETS) {
      lockTimer = 0;
      lockResets++;
    }
    isGrounded = nowGrounded;
    if (!isGrounded) {
      lockTimer = 0;
    }
  }

  function moveHorizontal(dx) {
    if (state !== "playing" || !active || clearingRows.length > 0) {
      return false;
    }
    if (!collides(active.matrix, active.x + dx, active.y)) {
      active.x += dx;
      updateGroundedState(true);
      audio.move();
      return true;
    }
    return false;
  }

  function moveDown(isSoftDrop) {
    if (state !== "playing" || !active || clearingRows.length > 0) {
      return false;
    }
    if (!collides(active.matrix, active.x, active.y + 1)) {
      active.y += 1;
      dropTimer = 0;
      if (isSoftDrop) {
        addScore(1);
        audio.softDrop();
      }
      isGrounded = collides(active.matrix, active.x, active.y + 1);
      if (isGrounded) {
        lockTimer = 0;
      }
      return true;
    }
    isGrounded = true;
    return false;
  }

  function rotatePiece(dir) {
    if (state !== "playing" || !active || clearingRows.length > 0) {
      return false;
    }
    if (active.type === "O") {
      return false;
    }

    var oldRot = active.rot;
    var newRot = (oldRot + dir + 4) % 4;
    var rotated = rotateMatrix(active.matrix, dir);
    var kickTable = active.type === "I" ? KICKS_I : KICKS_JLSTZ;
    var kicks = kickTable[oldRot + ">" + newRot] || [[0, 0]];

    for (var i = 0; i < kicks.length; i++) {
      var kx = kicks[i][0];
      var ky = kicks[i][1];
      // Negate Y offset: standard SRS tables are Y-up, canvas rows are Y-down
      var nx = active.x + kx;
      var ny = active.y - ky;
      if (!collides(rotated, nx, ny)) {
        active.matrix = rotated;
        active.rot = newRot;
        active.x = nx;
        active.y = ny;
        updateGroundedState(true);
        audio.rotate();
        return true;
      }
    }
    return false;
  }

  function hardDrop() {
    if (state !== "playing" || !active || clearingRows.length > 0) {
      return;
    }
    var dropped = 0;
    while (!collides(active.matrix, active.x, active.y + 1)) {
      active.y += 1;
      dropped++;
    }
    if (dropped > 0) {
      addScore(dropped * 2);
    }
    audio.hardDrop();
    triggerBoardShake();
    lockActivePiece();
  }

  function holdPiece() {
    if (state !== "playing" || !active || !canHold || clearingRows.length > 0) {
      return;
    }
    audio.hold();
    var currentType = active.type;
    if (holdType === null) {
      holdType = currentType;
      spawnNextPiece();
    } else {
      var swapType = holdType;
      holdType = currentType;
      active = createPiece(swapType);
      dropTimer = 0;
      lockTimer = 0;
      lockResets = 0;
      if (collides(active.matrix, active.x, active.y)) {
        triggerGameOver();
        return;
      }
      isGrounded = collides(active.matrix, active.x, active.y + 1);
    }
    canHold = false;
  }

  function lockActivePiece() {
    if (!active) {
      return;
    }
    var m = active.matrix;
    var toppedOut = true;
    for (var r = 0; r < m.length; r++) {
      for (var c = 0; c < m[r].length; c++) {
        if (!m[r][c]) {
          continue;
        }
        var ny = active.y + r;
        var nx = active.x + c;
        if (ny >= HIDDEN_ROWS) {
          toppedOut = false;
        }
        if (ny >= 0 && ny < TOTAL_ROWS && nx >= 0 && nx < COLS) {
          board[ny][nx] = active.type;
        }
      }
    }

    active = null;
    isGrounded = false;
    lockTimer = 0;
    lockResets = 0;
    dropTimer = 0;

    if (toppedOut) {
      triggerGameOver();
      return;
    }

    var fullRows = findFullRows();
    if (fullRows.length > 0) {
      clearingRows = fullRows;
      clearTimer = 0;
      var isB2B = fullRows.length === 4 && backToBackTetris;
      audio.clear(fullRows.length, isB2B);
    } else {
      combo = -1;
      canHold = true;
      audio.lock();
      updateHUD();
      spawnNextPiece();
    }
  }

  function findFullRows() {
    var full = [];
    for (var r = 0; r < TOTAL_ROWS; r++) {
      var complete = true;
      for (var c = 0; c < COLS; c++) {
        if (board[r][c] === null) {
          complete = false;
          break;
        }
      }
      if (complete) {
        full.push(r);
      }
    }
    return full;
  }

  function finalizeLineClear() {
    var count = clearingRows.length;
    var clearingSet = {};
    for (var i = 0; i < count; i++) {
      clearingSet[clearingRows[i]] = true;
    }

    var nextBoard = [];
    for (var r = 0; r < TOTAL_ROWS; r++) {
      if (!clearingSet[r]) {
        nextBoard.push(board[r]);
      }
    }
    while (nextBoard.length < TOTAL_ROWS) {
      var emptyRow = [];
      for (var c = 0; c < COLS; c++) {
        emptyRow.push(null);
      }
      nextBoard.unshift(emptyRow);
    }
    board = nextBoard;
    clearingRows = [];
    clearTimer = 0;

    // Combo
    combo = combo + 1;

    // Score calculation
    var base = LINE_SCORES[count] || 0;
    var points = base * level;
    var isB2B = false;

    if (count === 4) {
      if (backToBackTetris) {
        points = Math.floor(points * 1.5);
        isB2B = true;
      }
      backToBackTetris = true;
    } else {
      backToBackTetris = false;
    }

    var comboBonus = 0;
    if (combo >= 1) {
      comboBonus = 50 * combo * level;
      points += comboBonus;
    }

    addScore(points);
    lines += count;

    var prevLevel = level;
    level = Math.floor(lines / 10) + 1;
    var leveledUp = level > prevLevel;

    // Build callout text
    var calloutParts = [];
    var accentClass = "accent-cyan";
    if (count === 2) {
      calloutParts.push("DOUBLE");
    } else if (count === 3) {
      calloutParts.push("TRIPLE");
      accentClass = "accent-gold";
    } else if (count === 4) {
      calloutParts.push(isB2B ? "BACK-TO-BACK!\nTETRIS!" : "TETRIS!");
      accentClass = "accent-gold";
    }

    if (combo >= 1) {
      calloutParts.push("COMBO ×" + combo);
      if (count < 4) {
        accentClass = "accent-pink";
      }
    }

    if (leveledUp) {
      calloutParts.push("LEVEL UP!");
      accentClass = "accent-cyan";
      audio.levelUp();
    }

    if (calloutParts.length > 0) {
      showCallout(calloutParts.join("\n"), accentClass);
    }

    canHold = true;
    updateHUD();
    spawnNextPiece();
  }

  function addScore(delta) {
    score += delta;
    if (score > highScore) {
      highScore = score;
      saveHighScore(highScore);
    }
    updateHUD();
  }

  function triggerBoardShake() {
    if (!boardWrapper) {
      return;
    }
    boardWrapper.classList.remove("shake");
    // Force reflow to restart animation
    void boardWrapper.offsetWidth;
    boardWrapper.classList.add("shake");
  }

  function showCallout(text, accentClass) {
    if (!calloutEl) {
      return;
    }
    calloutEl.textContent = text;
    calloutEl.className = "callout";
    void calloutEl.offsetWidth;
    calloutEl.className = "callout show " + (accentClass || "accent-cyan");
    if (calloutTimer) {
      clearTimeout(calloutTimer);
    }
    calloutTimer = setTimeout(function () {
      calloutEl.className = "callout";
    }, 1100);
  }

  function triggerGameOver() {
    state = "gameover";
    clearHeldInputs();
    audio.gameOver();
    updateUIState();
  }

  function clearHeldInputs() {
    heldKeys.left = false;
    heldKeys.right = false;
    heldKeys.down = false;
    moveDir = 0;
    dasTimer = 0;
    arrTimer = 0;
    softDropTimer = 0;
  }

  function resetGameData() {
    board = createEmptyBoard();
    queue = [];
    ensureQueue();
    active = null;
    holdType = null;
    canHold = true;
    score = 0;
    level = 1;
    lines = 0;
    combo = -1;
    backToBackTetris = false;
    dropTimer = 0;
    lockTimer = 0;
    lockResets = 0;
    isGrounded = false;
    clearingRows = [];
    clearTimer = 0;
    clearHeldInputs();
    updateHUD();
  }

  function start() {
    audio.unlock();
    resetGameData();
    state = "playing";
    spawnNextPiece();
    updateUIState();
    lastTime = performance.now();
  }

  function restart() {
    start();
  }

  function togglePause() {
    if (state === "idle" || state === "gameover") {
      start();
      return;
    }
    if (state === "playing") {
      state = "paused";
      clearHeldInputs();
    } else if (state === "paused") {
      audio.unlock();
      state = "playing";
      lastTime = performance.now();
    }
    updateUIState();
  }

  function pauseIfPlaying() {
    if (state === "playing") {
      state = "paused";
      clearHeldInputs();
      updateUIState();
    }
  }

  function updateHUD() {
    if (scoreEl) scoreEl.textContent = String(score);
    if (highScoreEl) highScoreEl.textContent = String(highScore);
    if (levelEl) levelEl.textContent = String(level);
    if (linesEl) linesEl.textContent = String(lines);
    if (comboEl) comboEl.textContent = String(Math.max(0, combo));
  }

  function updateSoundButton() {
    if (!btnSound) return;
    var on = !audio.isMuted();
    btnSound.textContent = on ? "音效：开" : "音效：关";
    btnSound.setAttribute("aria-pressed", on ? "true" : "false");
  }

  function updateGhostButton() {
    if (!btnGhost) return;
    btnGhost.textContent = showGhost ? "落点提示：开" : "落点提示：关";
    btnGhost.setAttribute("aria-pressed", showGhost ? "true" : "false");
  }

  function updateUIState() {
    if (state === "playing") {
      overlayEl.classList.add("hidden");
      btnTogglePause.textContent = "暂停";
      btnOverlayRestart.classList.add("hidden");
      overlayStatsEl.classList.add("hidden");
      return;
    }

    overlayEl.classList.remove("hidden");

    if (state === "idle") {
      overlayTitleEl.textContent = "俄罗斯方块";
      overlaySubtitleEl.textContent = "经典益智 · 准备开始";
      btnOverlayPrimary.textContent = "开始游戏";
      btnOverlayRestart.classList.add("hidden");
      overlayStatsEl.classList.add("hidden");
      btnTogglePause.textContent = "开始游戏";
    } else if (state === "paused") {
      overlayTitleEl.textContent = "已暂停";
      overlaySubtitleEl.textContent = "按 P / Esc 或点击继续";
      btnOverlayPrimary.textContent = "继续游戏";
      btnOverlayRestart.classList.remove("hidden");
      overlayStatsEl.classList.add("hidden");
      btnTogglePause.textContent = "继续游戏";
    } else if (state === "gameover") {
      overlayTitleEl.textContent = "游戏结束";
      overlaySubtitleEl.textContent = score >= highScore && score > 0 ? "创下最高分纪录！" : "再接再厉";
      btnOverlayPrimary.textContent = "再来一局";
      btnOverlayRestart.classList.add("hidden");
      overlayStatsEl.classList.remove("hidden");
      overlayStatsEl.innerHTML =
        '<div class="overlay-stat-item"><span>本局得分</span><span>' + score + "</span></div>" +
        '<div class="overlay-stat-item"><span>最高分</span><span>' + highScore + "</span></div>" +
        '<div class="overlay-stat-item"><span>等级</span><span>' + level + "</span></div>" +
        '<div class="overlay-stat-item"><span>消除行数</span><span>' + lines + "</span></div>";
      btnTogglePause.textContent = "再来一局";
    }
  }

  // Canvas setup with HiDPI scaling
  function setupCanvas(canvas, logicalWidth, logicalHeight) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(logicalWidth * dpr);
    canvas.height = Math.round(logicalHeight * dpr);
    var context = canvas.getContext("2d");
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    return context;
  }

  function refreshCanvasScales() {
    if (!boardCanvas || !holdCanvas || !nextCanvas) {
      return;
    }
    boardCtx = setupCanvas(boardCanvas, BOARD_WIDTH, BOARD_HEIGHT);
    holdCtx = setupCanvas(holdCanvas, HOLD_WIDTH, HOLD_HEIGHT);
    nextCtx = setupCanvas(nextCanvas, NEXT_WIDTH, NEXT_HEIGHT);
  }

  function adjustHex(hex, factor) {
    var r = parseInt(hex.slice(1, 3), 16);
    var g = parseInt(hex.slice(3, 5), 16);
    var b = parseInt(hex.slice(5, 7), 16);
    if (factor >= 0) {
      r = Math.round(r + (255 - r) * factor);
      g = Math.round(g + (255 - g) * factor);
      b = Math.round(b + (255 - b) * factor);
    } else {
      var mult = 1 + factor;
      r = Math.round(r * mult);
      g = Math.round(g * mult);
      b = Math.round(b * mult);
    }
    return "rgb(" + r + "," + g + "," + b + ")";
  }

  function hexToRgba(hex, alpha) {
    var r = parseInt(hex.slice(1, 3), 16);
    var g = parseInt(hex.slice(3, 5), 16);
    var b = parseInt(hex.slice(5, 7), 16);
    return "rgba(" + r + "," + g + "," + b + "," + alpha + ")";
  }

  function drawBlock(ctx, x, y, size, color, alpha) {
    ctx.save();
    if (typeof alpha === "number" && alpha < 1) {
      ctx.globalAlpha = alpha;
    }

    var pad = 1;
    var bx = x + pad;
    var by = y + pad;
    var bs = size - pad * 2;
    var bevel = Math.max(2.5, bs * 0.14);

    // Base fill
    ctx.fillStyle = color;
    ctx.fillRect(bx, by, bs, bs);

    // Top highlight bevel
    ctx.fillStyle = adjustHex(color, 0.42);
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + bs, by);
    ctx.lineTo(bx + bs - bevel, by + bevel);
    ctx.lineTo(bx + bevel, by + bevel);
    ctx.closePath();
    ctx.fill();

    // Left highlight bevel
    ctx.fillStyle = adjustHex(color, 0.24);
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + bevel, by + bevel);
    ctx.lineTo(bx + bevel, by + bs - bevel);
    ctx.lineTo(bx, by + bs);
    ctx.closePath();
    ctx.fill();

    // Bottom shade bevel
    ctx.fillStyle = adjustHex(color, -0.38);
    ctx.beginPath();
    ctx.moveTo(bx, by + bs);
    ctx.lineTo(bx + bevel, by + bs - bevel);
    ctx.lineTo(bx + bs - bevel, by + bs - bevel);
    ctx.lineTo(bx + bs, by + bs);
    ctx.closePath();
    ctx.fill();

    // Right shade bevel
    ctx.fillStyle = adjustHex(color, -0.24);
    ctx.beginPath();
    ctx.moveTo(bx + bs, by);
    ctx.lineTo(bx + bs, by + bs);
    ctx.lineTo(bx + bs - bevel, by + bs - bevel);
    ctx.lineTo(bx + bs - bevel, by + bevel);
    ctx.closePath();
    ctx.fill();

    // Inner subtle gloss
    var grad = ctx.createLinearGradient(bx, by + bevel, bx, by + bs - bevel);
    grad.addColorStop(0, "rgba(255, 255, 255, 0.24)");
    grad.addColorStop(0.45, "rgba(255, 255, 255, 0.04)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0.14)");
    ctx.fillStyle = grad;
    ctx.fillRect(bx + bevel, by + bevel, bs - bevel * 2, bs - bevel * 2);

    ctx.restore();
  }

  function drawGhostBlock(ctx, x, y, size, color) {
    var pad = 1.5;
    var bx = x + pad;
    var by = y + pad;
    var bs = size - pad * 2;
    ctx.save();
    ctx.fillStyle = hexToRgba(color, 0.14);
    ctx.fillRect(bx, by, bs, bs);
    ctx.strokeStyle = hexToRgba(color, 0.72);
    ctx.lineWidth = 1.6;
    ctx.strokeRect(bx + 0.5, by + 0.5, bs - 1, bs - 1);
    ctx.restore();
  }

  function renderBoard() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    boardCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background
    boardCtx.fillStyle = "#070b18";
    boardCtx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);

    // Subtle grid lines
    boardCtx.strokeStyle = "rgba(148, 163, 214, 0.08)";
    boardCtx.lineWidth = 1;
    boardCtx.beginPath();
    for (var c = 1; c < COLS; c++) {
      var gx = c * BOARD_CELL + 0.5;
      boardCtx.moveTo(gx, 0);
      boardCtx.lineTo(gx, BOARD_HEIGHT);
    }
    for (var r = 1; r < VISIBLE_ROWS; r++) {
      var gy = r * BOARD_CELL + 0.5;
      boardCtx.moveTo(0, gy);
      boardCtx.lineTo(BOARD_WIDTH, gy);
    }
    boardCtx.stroke();

    // Locked blocks
    for (var row = HIDDEN_ROWS; row < TOTAL_ROWS; row++) {
      for (var col = 0; col < COLS; col++) {
        var cell = board[row][col];
        if (cell !== null) {
          drawBlock(
            boardCtx,
            col * BOARD_CELL,
            (row - HIDDEN_ROWS) * BOARD_CELL,
            BOARD_CELL,
            PIECE_COLORS[cell],
            1
          );
        }
      }
    }

    // Ghost piece
    if (active && showGhost && clearingRows.length === 0 && state !== "idle") {
      var ghostY = getGhostY();
      if (ghostY > active.y) {
        var gm = active.matrix;
        var gc = PIECE_COLORS[active.type];
        for (var gr = 0; gr < gm.length; gr++) {
          for (var gcol = 0; gcol < gm[gr].length; gcol++) {
            if (!gm[gr][gcol]) continue;
            var vy = ghostY + gr - HIDDEN_ROWS;
            if (vy >= 0 && vy < VISIBLE_ROWS) {
              drawGhostBlock(
                boardCtx,
                (active.x + gcol) * BOARD_CELL,
                vy * BOARD_CELL,
                BOARD_CELL,
                gc
              );
            }
          }
        }
      }
    }

    // Active piece
    if (active && clearingRows.length === 0) {
      var am = active.matrix;
      var ac = PIECE_COLORS[active.type];
      for (var ar = 0; ar < am.length; ar++) {
        for (var acol = 0; acol < am[ar].length; acol++) {
          if (!am[ar][acol]) continue;
          var avy = active.y + ar - HIDDEN_ROWS;
          if (avy >= 0 && avy < VISIBLE_ROWS) {
            drawBlock(
              boardCtx,
              (active.x + acol) * BOARD_CELL,
              avy * BOARD_CELL,
              BOARD_CELL,
              ac,
              1
            );
          }
        }
      }
    }

    // Line clear flash + sweep animation
    if (clearingRows.length > 0) {
      var progress = Math.min(1, clearTimer / LINE_CLEAR_DURATION);
      var flashAlpha = Math.sin(progress * Math.PI);
      for (var i = 0; i < clearingRows.length; i++) {
        var clrRow = clearingRows[i] - HIDDEN_ROWS;
        if (clrRow < 0 || clrRow >= VISIBLE_ROWS) continue;
        var ry = clrRow * BOARD_CELL;

        // Bright white flash overlay
        boardCtx.fillStyle = "rgba(255, 255, 255," + (0.25 + 0.72 * flashAlpha).toFixed(3) + ")";
        boardCtx.fillRect(0, ry, BOARD_WIDTH, BOARD_CELL);

        // Sweeping cyan beam
        var beamWidth = BOARD_WIDTH * 0.35;
        var beamX = -beamWidth + (BOARD_WIDTH + beamWidth * 2) * progress;
        var beamGrad = boardCtx.createLinearGradient(beamX, 0, beamX + beamWidth, 0);
        beamGrad.addColorStop(0, "rgba(0, 229, 255, 0)");
        beamGrad.addColorStop(0.5, "rgba(165, 243, 252, 0.9)");
        beamGrad.addColorStop(1, "rgba(0, 229, 255, 0)");
        boardCtx.fillStyle = beamGrad;
        boardCtx.fillRect(0, ry, BOARD_WIDTH, BOARD_CELL);
      }
    }
  }

  function drawPieceCentered(ctx, type, boxX, boxY, boxW, boxH, cellSize, alpha) {
    var shape = SHAPES[type];
    if (!shape) {
      return;
    }
    // Compute tight bounding box of filled cells
    var minX = shape[0].length, maxX = -1, minY = shape.length, maxY = -1;
    for (var r = 0; r < shape.length; r++) {
      for (var c = 0; c < shape[r].length; c++) {
        if (shape[r][c]) {
          if (c < minX) minX = c;
          if (c > maxX) maxX = c;
          if (r < minY) minY = r;
          if (r > maxY) maxY = r;
        }
      }
    }
    var pieceW = (maxX - minX + 1) * cellSize;
    var pieceH = (maxY - minY + 1) * cellSize;
    var offsetX = boxX + (boxW - pieceW) / 2 - minX * cellSize;
    var offsetY = boxY + (boxH - pieceH) / 2 - minY * cellSize;
    var color = PIECE_COLORS[type];

    for (var rr = minY; rr <= maxY; rr++) {
      for (var cc = minX; cc <= maxX; cc++) {
        if (shape[rr][cc]) {
          drawBlock(ctx, offsetX + cc * cellSize, offsetY + rr * cellSize, cellSize, color, alpha);
        }
      }
    }
  }

  function renderHold() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    holdCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    holdCtx.clearRect(0, 0, HOLD_WIDTH, HOLD_HEIGHT);
    if (holdType) {
      drawPieceCentered(
        holdCtx,
        holdType,
        0,
        0,
        HOLD_WIDTH,
        HOLD_HEIGHT,
        22,
        canHold ? 1 : 0.35
      );
    }
  }

  function renderNext() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    nextCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    nextCtx.clearRect(0, 0, NEXT_WIDTH, NEXT_HEIGHT);

    var slotH = NEXT_HEIGHT / 3;
    for (var i = 0; i < 3; i++) {
      var type = queue[i];
      if (type) {
        drawPieceCentered(
          nextCtx,
          type,
          0,
          i * slotH,
          NEXT_WIDTH,
          slotH,
          21,
          1
        );
      }
      if (i < 2) {
        nextCtx.strokeStyle = "rgba(148, 163, 214, 0.08)";
        nextCtx.lineWidth = 1;
        nextCtx.beginPath();
        nextCtx.moveTo(14, (i + 1) * slotH + 0.5);
        nextCtx.lineTo(NEXT_WIDTH - 14, (i + 1) * slotH + 0.5);
        nextCtx.stroke();
      }
    }
  }

  function render() {
    renderBoard();
    renderHold();
    renderNext();
  }

  function update(dt) {
    if (state !== "playing") {
      return;
    }

    // Handle active line clear animation
    if (clearingRows.length > 0) {
      clearTimer += dt;
      if (clearTimer >= LINE_CLEAR_DURATION) {
        finalizeLineClear();
      }
      return;
    }

    // Horizontal DAS / ARR
    if (moveDir !== 0) {
      dasTimer += dt;
      if (dasTimer >= DAS_MS) {
        arrTimer += dt;
        while (arrTimer >= ARR_MS) {
          arrTimer -= ARR_MS;
          if (!moveHorizontal(moveDir)) {
            break;
          }
        }
      }
    }

    // Soft drop repeat
    if (heldKeys.down) {
      softDropTimer += dt;
      while (softDropTimer >= SOFT_DROP_MS) {
        softDropTimer -= SOFT_DROP_MS;
        if (!moveDown(true)) {
          break;
        }
      }
    }

    // Gravity
    if (active) {
      if (!isGrounded) {
        dropTimer += dt;
        var interval = getDropInterval();
        while (dropTimer >= interval) {
          dropTimer -= interval;
          if (!moveDown(false)) {
            break;
          }
        }
      } else {
        lockTimer += dt;
        if (lockTimer >= LOCK_DELAY_MS) {
          lockActivePiece();
        }
      }
    }
  }

  function loop(timestamp) {
    var dt = lastTime ? Math.min(timestamp - lastTime, 100) : 0;
    lastTime = timestamp;
    update(dt);
    render();
    rafId = window.requestAnimationFrame(loop);
  }

  function setHorizontalDirection(dir) {
    if (moveDir !== dir) {
      moveDir = dir;
      dasTimer = 0;
      arrTimer = 0;
    }
  }

  function onKeyDown(e) {
    var code = e.code;
    if (
      code === "ArrowLeft" ||
      code === "ArrowRight" ||
      code === "ArrowDown" ||
      code === "ArrowUp" ||
      code === "Space"
    ) {
      e.preventDefault();
    }

    // Global controls (non-repeating)
    if (!e.repeat) {
      if (code === "KeyP" || code === "Escape") {
        if (state === "playing" || state === "paused") {
          togglePause();
        }
        return;
      }
      if (code === "KeyR") {
        if (state !== "idle") {
          restart();
        }
        return;
      }
    }

    if (state !== "playing") {
      if (!e.repeat && code === "Space" && (state === "idle" || state === "gameover")) {
        start();
      }
      return;
    }

    audio.unlock();

    if (code === "ArrowLeft") {
      if (!heldKeys.left) {
        heldKeys.left = true;
        setHorizontalDirection(-1);
        moveHorizontal(-1);
      }
      return;
    }
    if (code === "ArrowRight") {
      if (!heldKeys.right) {
        heldKeys.right = true;
        setHorizontalDirection(1);
        moveHorizontal(1);
      }
      return;
    }
    if (code === "ArrowDown") {
      if (!heldKeys.down) {
        heldKeys.down = true;
        softDropTimer = 0;
        moveDown(true);
      }
      return;
    }

    if (e.repeat) {
      return;
    }

    if (code === "ArrowUp" || code === "KeyX") {
      rotatePiece(1);
    } else if (code === "KeyZ") {
      rotatePiece(-1);
    } else if (code === "Space") {
      hardDrop();
    } else if (code === "KeyC" || code === "ShiftLeft" || code === "ShiftRight") {
      holdPiece();
    }
  }

  function onKeyUp(e) {
    var code = e.code;
    if (code === "ArrowLeft") {
      heldKeys.left = false;
      if (heldKeys.right) {
        setHorizontalDirection(1);
      } else {
        setHorizontalDirection(0);
      }
    } else if (code === "ArrowRight") {
      heldKeys.right = false;
      if (heldKeys.left) {
        setHorizontalDirection(-1);
      } else {
        setHorizontalDirection(0);
      }
    } else if (code === "ArrowDown") {
      heldKeys.down = false;
      softDropTimer = 0;
    }
  }

  function bindTouchControls() {
    var buttons = document.querySelectorAll(".touch-btn[data-action]");
    for (var i = 0; i < buttons.length; i++) {
      (function (btn) {
        var action = btn.getAttribute("data-action");
        var repeatId = null;

        function trigger() {
          if (state !== "playing") return;
          audio.unlock();
          if (action === "left") moveHorizontal(-1);
          else if (action === "right") moveHorizontal(1);
          else if (action === "down") moveDown(true);
          else if (action === "rotateCW") rotatePiece(1);
          else if (action === "hardDrop") hardDrop();
          else if (action === "hold") holdPiece();
        }

        function stopRepeat() {
          if (repeatId) {
            clearInterval(repeatId);
            repeatId = null;
          }
        }

        btn.addEventListener("pointerdown", function (ev) {
          ev.preventDefault();
          trigger();
          if (action === "left" || action === "right" || action === "down") {
            stopRepeat();
            repeatId = setInterval(trigger, action === "down" ? 55 : 95);
          }
        });

        btn.addEventListener("pointerup", stopRepeat);
        btn.addEventListener("pointercancel", stopRepeat);
        btn.addEventListener("pointerleave", stopRepeat);
        btn.addEventListener("click", function () {
          btn.blur();
        });
      })(buttons[i]);
    }
  }

  function bindEvents() {
    btnOverlayPrimary.addEventListener("click", function () {
      btnOverlayPrimary.blur();
      if (state === "paused") {
        togglePause();
      } else {
        start();
      }
    });

    btnOverlayRestart.addEventListener("click", function () {
      btnOverlayRestart.blur();
      restart();
    });

    btnTogglePause.addEventListener("click", function () {
      btnTogglePause.blur();
      togglePause();
    });

    btnRestart.addEventListener("click", function () {
      btnRestart.blur();
      restart();
    });

    btnSound.addEventListener("click", function () {
      btnSound.blur();
      audio.toggleMute();
      updateSoundButton();
    });

    btnGhost.addEventListener("click", function () {
      btnGhost.blur();
      showGhost = !showGhost;
      updateGhostButton();
    });

    window.addEventListener("keydown", onKeyDown, { passive: false });
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", pauseIfPlaying);
    window.addEventListener("resize", refreshCanvasScales);

    bindTouchControls();
  }

  function getState() {
    return {
      state: state,
      score: score,
      highScore: highScore,
      level: level,
      lines: lines,
      combo: Math.max(0, combo),
      holdType: holdType,
      canHold: canHold,
      nextQueue: queue.slice(0, 3),
      showGhost: showGhost,
      muted: audio.isMuted(),
      active: active
        ? {
            type: active.type,
            x: active.x,
            y: active.y,
            rot: active.rot
          }
        : null,
      clearingRows: clearingRows.slice()
    };
  }

  function init() {
    boardCanvas = document.getElementById("board-canvas");
    holdCanvas = document.getElementById("hold-canvas");
    nextCanvas = document.getElementById("next-canvas");
    boardWrapper = document.getElementById("board-wrapper");
    calloutEl = document.getElementById("callout");

    overlayEl = document.getElementById("overlay");
    overlayTitleEl = document.getElementById("overlay-title");
    overlaySubtitleEl = document.getElementById("overlay-subtitle");
    overlayStatsEl = document.getElementById("overlay-stats");
    btnOverlayPrimary = document.getElementById("btn-overlay-primary");
    btnOverlayRestart = document.getElementById("btn-overlay-restart");

    btnTogglePause = document.getElementById("btn-toggle-pause");
    btnRestart = document.getElementById("btn-restart");
    btnSound = document.getElementById("btn-sound");
    btnGhost = document.getElementById("btn-ghost");

    scoreEl = document.getElementById("score");
    highScoreEl = document.getElementById("high-score");
    levelEl = document.getElementById("level");
    linesEl = document.getElementById("lines");
    comboEl = document.getElementById("combo");

    highScore = loadHighScore();
    refreshCanvasScales();
    resetGameData();
    updateSoundButton();
    updateGhostButton();
    updateUIState();
    bindEvents();

    lastTime = performance.now();
    rafId = window.requestAnimationFrame(loop);
  }

  window.TetrisGame = {
    start: start,
    togglePause: togglePause,
    restart: restart,
    getState: getState
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
