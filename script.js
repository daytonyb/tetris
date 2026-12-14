(() => {
  'use strict';

  const COLS = 10;
  const ROWS = 20;
  const COLORS = {
    I: '#43d9ff', O: '#f6d94d', T: '#a879ff',
    S: '#7fe05f', Z: '#ff5b72', J: '#5d86ff', L: '#ff9c42'
  };
  const SHAPES = {
    I: [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]],
    O: [[1,1],[1,1]],
    T: [[0,1,0],[1,1,1],[0,0,0]],
    S: [[0,1,1],[1,1,0],[0,0,0]],
    Z: [[1,1,0],[0,1,1],[0,0,0]],
    J: [[1,0,0],[1,1,1],[0,0,0]],
    L: [[0,0,1],[1,1,1],[0,0,0]]
  };
  const KICKS_JLSTZ = {
    '0>1': [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
    '1>0': [[0,0],[1,0],[1,-1],[0,2],[1,2]],
    '1>2': [[0,0],[1,0],[1,-1],[0,2],[1,2]],
    '2>1': [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
    '2>3': [[0,0],[1,0],[1,1],[0,-2],[1,-2]],
    '3>2': [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
    '3>0': [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
    '0>3': [[0,0],[1,0],[1,1],[0,-2],[1,-2]]
  };
  const KICKS_I = {
    '0>1': [[0,0],[-2,0],[1,0],[-2,-1],[1,2]],
    '1>0': [[0,0],[2,0],[-1,0],[2,1],[-1,-2]],
    '1>2': [[0,0],[-1,0],[2,0],[-1,2],[2,-1]],
    '2>1': [[0,0],[1,0],[-2,0],[1,-2],[-2,1]],
    '2>3': [[0,0],[2,0],[-1,0],[2,1],[-1,-2]],
    '3>2': [[0,0],[-2,0],[1,0],[-2,-1],[1,2]],
    '3>0': [[0,0],[1,0],[-2,0],[1,-2],[-2,1]],
    '0>3': [[0,0],[-1,0],[2,0],[-1,2],[2,-1]]
  };
  // Atomic TETR.IO-style 180° kicks. SRS itself only defines 90° rotations.
  const KICKS_180 = {
    '0>2': [[0,0],[0,1],[1,1],[-1,1],[1,0],[-1,0]],
    '1>3': [[0,0],[1,0],[1,2],[1,1],[0,2],[0,1]],
    '2>0': [[0,0],[0,-1],[-1,-1],[1,-1],[-1,0],[1,0]],
    '3>1': [[0,0],[-1,0],[-1,2],[-1,1],[0,2],[0,1]]
  };
  const KICKS_180_I = {
    '0>2': [[0,0],[0,1]],
    '1>3': [[0,0],[1,0]],
    '2>0': [[0,0],[0,-1]],
    '3>1': [[0,0],[-1,0]]
  };
  const PRESETS = {
    guideline: { left: 'ArrowLeft', right: 'ArrowRight', softDrop: 'ArrowDown', hardDrop: 'Space', rotateCW: 'ArrowUp', rotateCCW: 'KeyZ', rotate180: 'KeyA', hold: 'KeyC', pause: 'Escape' },
    wasd: { left: 'KeyA', right: 'KeyD', softDrop: 'KeyS', hardDrop: 'Space', rotateCW: 'KeyW', rotateCCW: 'KeyQ', rotate180: 'KeyE', hold: 'ShiftLeft', pause: 'Escape' }
  };
  let savedSettings = null;
  try { savedSettings = JSON.parse(localStorage.getItem('stackSettings') || 'null'); }
  catch (_) { localStorage.removeItem('stackSettings'); }
  let settings = {
    das: 167, arr: 33, sdf: 20,
    binds: { ...PRESETS.guideline },
    ...(savedSettings || {}),
    binds: { ...PRESETS.guideline, ...(savedSettings?.binds || {}) }
  };
  if (!savedSettings?.binds?.rotate180) {
    const usedCodes = new Set(Object.entries(settings.binds)
      .filter(([action]) => action !== 'rotate180')
      .map(([, code]) => code));
    settings.binds.rotate180 = ['KeyA', 'KeyE', 'KeyX', 'KeyR'].find(code => !usedCodes.has(code)) || 'KeyA';
    if (savedSettings) localStorage.setItem('stackSettings', JSON.stringify(settings));
  }
  const held = {
    left: { down: false, started: 0, repeated: 0 },
    right: { down: false, started: 0, repeated: 0 },
    softDrop: { down: false, repeated: 0 }
  };
  let horizontalPriority = null;

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const holdCanvas = document.getElementById('holdCanvas');
  const nextCanvases = [...document.querySelectorAll('.next-canvas')];
  const scoreEl = document.getElementById('score');
  const highScoreEl = document.getElementById('highScore');
  const levelEl = document.getElementById('level');
  const linesEl = document.getElementById('lines');
  const ppsEl = document.getElementById('pps');
  const progressText = document.getElementById('levelProgressText');
  const progressBar = document.getElementById('levelProgressBar');
  const startOverlay = document.getElementById('startOverlay');
  const pauseOverlay = document.getElementById('pauseOverlay');
  const gameOverOverlay = document.getElementById('gameOverOverlay');
  const pauseButton = document.getElementById('pauseButton');
  const soundButton = document.getElementById('soundButton');
  const settingsModal = document.getElementById('settingsModal');
  let listeningFor = null;
  let settingsWasPlaying = false;

  let board = createBoard();
  let current = null;
  let hold = null;
  let canHold = true;
  let queue = [];
  let score = 0;
  let lines = 0;
  let level = 1;
  let highScore = Number(localStorage.getItem('stackHighScore')) || 0;
  let state = 'ready';
  let lastTime = 0;
  let dropCounter = 0;
  let animationId = null;
  let muted = false;
  let audioContext = null;
  let groundedAt = null;
  let lockResets = 0;
  let piecesPlaced = 0;
  let activeTimeMs = 0;
  let lastPpsRender = 0;

  highScoreEl.textContent = highScore.toLocaleString();

  function createBoard() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  }

  function shuffledBag() {
    const bag = Object.keys(SHAPES);
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    return bag;
  }

  function fillQueue() {
    while (queue.length < 5) queue.push(...shuffledBag());
  }

  function makePiece(type) {
    const matrix = SHAPES[type].map(row => [...row]);
    return { type, matrix, rotation: 0, x: Math.floor((COLS - matrix[0].length) / 2), y: type === 'I' ? -1 : 0 };
  }

  function spawnPiece() {
    fillQueue();
    current = makePiece(queue.shift());
    canHold = true;
    groundedAt = null;
    lockResets = 0;
    drawSidePieces();
    if (collides(current)) endGame();
  }

  function collides(piece, offsetX = 0, offsetY = 0, matrix = piece.matrix) {
    for (let y = 0; y < matrix.length; y++) {
      for (let x = 0; x < matrix[y].length; x++) {
        if (!matrix[y][x]) continue;
        const boardX = piece.x + x + offsetX;
        const boardY = piece.y + y + offsetY;
        if (boardX < 0 || boardX >= COLS || boardY >= ROWS) return true;
        if (boardY >= 0 && board[boardY][boardX]) return true;
      }
    }
    return false;
  }

  function move(dx) {
    if (state !== 'playing' || collides(current, dx, 0)) return;
    current.x += dx;
    resetLockDelay();
    sound(210, .025, 'square', .018);
    draw();
  }

  function softDrop(manual = true) {
    if (state !== 'playing') return;
    if (!collides(current, 0, 1)) {
      current.y++;
      if (manual) score += 1;
    }
    dropCounter = 0;
    updateStats();
    draw();
  }

  function sonicDrop() {
    if (state !== 'playing') return;
    let distance = 0;
    while (!collides(current, 0, 1)) {
      current.y++;
      distance++;
    }
    if (!distance) return;
    score += distance;
    dropCounter = 0;
    updateStats();
    draw();
  }

  function hardDrop() {
    if (state !== 'playing') return;
    let distance = 0;
    while (!collides(current, 0, 1)) {
      current.y++;
      distance++;
    }
    score += distance * 2;
    sound(95, .08, 'square', .06);
    lockPiece();
    updateStats();
    draw();
  }

  function rotateMatrix(matrix, direction) {
    if (direction === 2) return rotateMatrix(rotateMatrix(matrix, 1), 1);
    if (direction > 0) return matrix[0].map((_, i) => matrix.map(row => row[i]).reverse());
    return matrix[0].map((_, i) => matrix.map(row => row[row.length - 1 - i]));
  }

  function rotate(direction = 1) {
    if (state !== 'playing') return;
    if (current.type === 'O') {
      current.rotation = (current.rotation + (direction === 2 ? 2 : direction > 0 ? 1 : 3)) % 4;
      resetLockDelay();
      sound(330, .04, 'square', .025);
      return;
    }
    const from = current.rotation;
    const to = (from + (direction === 2 ? 2 : direction > 0 ? 1 : 3)) % 4;
    const rotated = rotateMatrix(current.matrix, direction);
    const table = direction === 2
      ? (current.type === 'I' ? KICKS_180_I : KICKS_180)
      : (current.type === 'I' ? KICKS_I : KICKS_JLSTZ);
    const kicks = table[`${from}>${to}`];
    for (const [kickX, kickY] of kicks) {
      if (!collides(current, kickX, -kickY, rotated)) {
        current.matrix = rotated;
        current.rotation = to;
        current.x += kickX;
        current.y -= kickY;
        resetLockDelay();
        sound(330, .04, 'square', .025);
        draw();
        return;
      }
    }
  }

  function holdPiece() {
    if (state !== 'playing' || !canHold) return;
    const currentType = current.type;
    if (hold) {
      current = makePiece(hold);
      hold = currentType;
    } else {
      hold = currentType;
      fillQueue();
      current = makePiece(queue.shift());
    }
    canHold = false;
    groundedAt = null;
    lockResets = 0;
    dropCounter = 0;
    sound(260, .06, 'sine', .03);
    drawSidePieces();
    draw();
    if (collides(current)) endGame();
  }

  function lockPiece() {
    piecesPlaced++;
    updatePps();
    let aboveTop = false;
    current.matrix.forEach((row, y) => row.forEach((value, x) => {
      if (!value) return;
      const boardY = current.y + y;
      if (boardY < 0) aboveTop = true;
      else board[boardY][current.x + x] = current.type;
    }));
    if (aboveTop) {
      endGame();
      return;
    }
    clearLines();
    spawnPiece();
  }

  function resetLockDelay() {
    if (groundedAt === null || lockResets >= 15) return;
    groundedAt = performance.now();
    lockResets++;
  }

  function clearLines() {
    let cleared = 0;
    for (let y = ROWS - 1; y >= 0; y--) {
      if (board[y].every(Boolean)) {
        board.splice(y, 1);
        board.unshift(Array(COLS).fill(null));
        cleared++;
        y++;
      }
    }
    if (cleared) {
      const points = [0, 100, 300, 500, 800];
      score += points[cleared] * level;
      lines += cleared;
      level = Math.floor(lines / 10) + 1;
      sound(cleared === 4 ? 740 : 520, .14, 'triangle', .07);
      updateStats();
    }
  }

  function getGhostY() {
    let y = current.y;
    while (!collides({ ...current, y }, 0, 1)) y++;
    return y;
  }

  function drawCell(context, x, y, size, color, alpha = 1) {
    const gap = Math.max(1, size * .07);
    context.globalAlpha = alpha;
    context.fillStyle = color;
    context.fillRect(x * size + gap, y * size + gap, size - gap * 2, size - gap * 2);
    context.fillStyle = 'rgba(255,255,255,.18)';
    context.fillRect(x * size + gap, y * size + gap, size - gap * 2, Math.max(1, size * .08));
    context.fillStyle = 'rgba(0,0,0,.16)';
    context.fillRect(x * size + gap, (y + 1) * size - gap - Math.max(1, size * .08), size - gap * 2, Math.max(1, size * .08));
    context.globalAlpha = 1;
  }

  function drawPiece(piece, yOverride = piece.y, alpha = 1) {
    const cell = canvas.width / COLS;
    piece.matrix.forEach((row, y) => row.forEach((value, x) => {
      if (value && yOverride + y >= 0) drawCell(ctx, piece.x + x, yOverride + y, cell, COLORS[piece.type], alpha);
    }));
  }

  function draw() {
    const cell = canvas.width / COLS;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#090c14';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = 'rgba(255,255,255,.025)';
    ctx.lineWidth = 1;
    for (let x = 1; x < COLS; x++) { ctx.beginPath(); ctx.moveTo(x * cell, 0); ctx.lineTo(x * cell, canvas.height); ctx.stroke(); }
    for (let y = 1; y < ROWS; y++) { ctx.beginPath(); ctx.moveTo(0, y * cell); ctx.lineTo(canvas.width, y * cell); ctx.stroke(); }
    board.forEach((row, y) => row.forEach((type, x) => { if (type) drawCell(ctx, x, y, cell, COLORS[type]); }));
    if (current && state !== 'ready') {
      if (state === 'playing') drawPiece(current, getGhostY(), .16);
      drawPiece(current);
    }
  }

  function drawPreview(previewCanvas, type) {
    const context = previewCanvas.getContext('2d');
    context.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
    if (!type) return;
    const matrix = SHAPES[type];
    const occupied = [];
    matrix.forEach((row, y) => row.forEach((v, x) => { if (v) occupied.push({ x, y }); }));
    const minX = Math.min(...occupied.map(c => c.x));
    const maxX = Math.max(...occupied.map(c => c.x));
    const minY = Math.min(...occupied.map(c => c.y));
    const maxY = Math.max(...occupied.map(c => c.y));
    const size = 21;
    const width = (maxX - minX + 1) * size;
    const height = (maxY - minY + 1) * size;
    const offsetX = (previewCanvas.width - width) / 2;
    const offsetY = (previewCanvas.height - height) / 2;
    occupied.forEach(c => {
      const x = offsetX + (c.x - minX) * size;
      const y = offsetY + (c.y - minY) * size;
      context.fillStyle = COLORS[type];
      context.fillRect(x + 1.5, y + 1.5, size - 3, size - 3);
      context.fillStyle = 'rgba(255,255,255,.18)';
      context.fillRect(x + 1.5, y + 1.5, size - 3, 2);
    });
  }

  function drawSidePieces() {
    fillQueue();
    drawPreview(holdCanvas, hold);
    nextCanvases.forEach((c, i) => drawPreview(c, queue[i]));
  }

  function updateStats() {
    scoreEl.textContent = score.toLocaleString();
    linesEl.textContent = lines;
    levelEl.textContent = level;
    const inLevel = lines % 10;
    progressText.textContent = `${inLevel} / 10 LINES`;
    progressBar.style.width = `${inLevel * 10}%`;
    updatePps();
    if (score > highScore) {
      highScore = score;
      highScoreEl.textContent = highScore.toLocaleString();
      localStorage.setItem('stackHighScore', String(highScore));
    }
  }

  function updatePps() {
    const pps = activeTimeMs > 0 ? piecesPlaced / (activeTimeMs / 1000) : 0;
    ppsEl.textContent = pps.toFixed(2);
  }

  function startGame() {
    board = createBoard();
    queue = [];
    hold = null;
    score = 0;
    lines = 0;
    level = 1;
    piecesPlaced = 0;
    activeTimeMs = 0;
    lastPpsRender = 0;
    state = 'playing';
    lastTime = performance.now();
    dropCounter = 0;
    releaseAllInputs();
    startOverlay.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    gameOverOverlay.classList.add('hidden');
    pauseButton.querySelector('span:last-child').textContent = 'PAUSE';
    spawnPiece();
    updateStats();
    draw();
    sound(440, .08, 'square', .04);
    if (!animationId) animationId = requestAnimationFrame(update);
  }

  function togglePause() {
    if (state === 'ready' || state === 'over') return;
    if (state === 'playing') {
      state = 'paused';
      pauseOverlay.classList.remove('hidden');
      pauseButton.querySelector('span:last-child').textContent = 'RESUME';
    } else {
      state = 'playing';
      lastTime = performance.now();
      pauseOverlay.classList.add('hidden');
      pauseButton.querySelector('span:last-child').textContent = 'PAUSE';
    }
  }

  function endGame() {
    state = 'over';
    document.getElementById('finalScore').textContent = score.toLocaleString();
    gameOverOverlay.classList.remove('hidden');
    updateStats();
    sound(130, .35, 'sawtooth', .05);
  }

  function update(time = 0) {
    const rawDelta = Math.max(0, time - lastTime);
    const delta = Math.min(rawDelta, 100);
    lastTime = time;
    if (state === 'playing') {
      activeTimeMs += rawDelta;
      processHeldInputs(time);
      dropCounter += delta;
      const interval = Math.max(90, 850 * Math.pow(.82, level - 1));
      if (dropCounter >= interval) softDrop(false);
      if (current && collides(current, 0, 1)) {
        if (groundedAt === null) groundedAt = time;
        else if (time - groundedAt >= 500) lockPiece();
      } else {
        groundedAt = null;
      }
      if (time - lastPpsRender >= 100) {
        updatePps();
        lastPpsRender = time;
      }
    }
    animationId = requestAnimationFrame(update);
  }

  function processHeldInputs(time) {
    const active = horizontalPriority && held[horizontalPriority];
    if (active?.down && time - active.started >= settings.das) {
      if (settings.arr === 0) {
        if (active.repeated !== Infinity) {
          while (!collides(current, horizontalPriority === 'left' ? -1 : 1, 0)) current.x += horizontalPriority === 'left' ? -1 : 1;
          active.repeated = Infinity;
          draw();
        }
      } else if (time - active.repeated >= settings.arr) {
        move(horizontalPriority === 'left' ? -1 : 1);
        active.repeated = time;
      }
    }
    const soft = held.softDrop;
    if (soft.down) {
      if (settings.sdf === 0) {
        sonicDrop();
        return;
      }
      const gravityInterval = Math.max(90, 850 * Math.pow(.82, level - 1));
      const softInterval = gravityInterval / settings.sdf;
      if (time - soft.repeated >= softInterval) {
        softDrop(true);
        soft.repeated = time;
      }
    }
  }

  function sound(frequency, duration, type = 'sine', volume = .04) {
    if (muted) return;
    try {
      audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = type;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(volume, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(.0001, audioContext.currentTime + duration);
      oscillator.connect(gain).connect(audioContext.destination);
      oscillator.start();
      oscillator.stop(audioContext.currentTime + duration);
    } catch (_) { /* Audio is optional. */ }
  }

  function actionForCode(code) {
    return Object.keys(settings.binds).find(action => settings.binds[action] === code);
  }

  function pressAction(action, time) {
    if (action === 'left' || action === 'right') {
      const key = held[action];
      if (key.down) return;
      key.down = true;
      key.started = time;
      key.repeated = time;
      horizontalPriority = action;
      move(action === 'left' ? -1 : 1);
      return;
    }
    if (action === 'softDrop') {
      if (held.softDrop.down) return;
      held.softDrop.down = true;
      held.softDrop.repeated = time;
      if (settings.sdf === 0) sonicDrop();
      else softDrop(true);
      return;
    }
    const actions = {
      hardDrop, rotateCW: () => rotate(1), rotateCCW: () => rotate(-1), rotate180: () => rotate(2),
      hold: holdPiece, pause: togglePause
    };
    actions[action]?.();
  }

  function releaseAction(action) {
    if (!held[action]) return;
    held[action].down = false;
    if (action === horizontalPriority) {
      const other = action === 'left' ? 'right' : 'left';
      horizontalPriority = held[other].down ? other : null;
      if (horizontalPriority) {
        held[other].started = performance.now();
        held[other].repeated = performance.now();
      }
    }
  }

  function releaseAllInputs() {
    Object.values(held).forEach(key => { key.down = false; });
    horizontalPriority = null;
  }

  document.addEventListener('keydown', event => {
    if (listeningFor) {
      event.preventDefault();
      if (event.code === 'Escape') {
        stopListening();
        return;
      }
      const conflict = actionForCode(event.code);
      if (conflict && conflict !== listeningFor) settings.binds[conflict] = settings.binds[listeningFor];
      settings.binds[listeningFor] = event.code;
      saveSettings();
      stopListening();
      renderSettings();
      return;
    }
    if (!settingsModal.classList.contains('hidden')) {
      if (event.code === 'Escape') closeSettings();
      return;
    }
    const action = actionForCode(event.code);
    if (action) {
      event.preventDefault();
      if (!event.repeat) pressAction(action, performance.now());
      return;
    }
    if (event.code === 'Enter' && (state === 'ready' || state === 'over')) startGame();
  });

  document.addEventListener('keyup', event => {
    const action = actionForCode(event.code);
    if (action) releaseAction(action);
  });

  document.getElementById('startButton').addEventListener('click', startGame);
  document.getElementById('restartButton').addEventListener('click', startGame);
  document.getElementById('resumeButton').addEventListener('click', togglePause);
  pauseButton.addEventListener('click', togglePause);
  soundButton.addEventListener('click', () => {
    muted = !muted;
    soundButton.classList.toggle('muted', muted);
    soundButton.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
    if (!muted) sound(440, .05, 'sine', .035);
  });

  const touchActions = { left: () => move(-1), right: () => move(1), rotate: () => rotate(1), rotate180: () => rotate(2), down: () => settings.sdf === 0 ? sonicDrop() : softDrop(true), drop: hardDrop, hold: holdPiece };
  document.querySelectorAll('[data-action]').forEach(button => {
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      touchActions[button.dataset.action]();
    });
  });

  window.addEventListener('blur', () => {
    releaseAllInputs();
    if (state === 'playing') togglePause();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'playing') togglePause(); });

  function formatCode(code) {
    const names = {
      ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
      Space: 'SPACE', Escape: 'ESC', ShiftLeft: 'L SHIFT', ShiftRight: 'R SHIFT',
      ControlLeft: 'L CTRL', ControlRight: 'R CTRL'
    };
    return names[code] || code.replace(/^Key/, '').replace(/^Digit/, '');
  }

  function saveSettings() {
    localStorage.setItem('stackSettings', JSON.stringify(settings));
  }

  function renderSettings() {
    document.getElementById('dasInput').value = settings.das;
    document.getElementById('arrInput').value = settings.arr;
    const sdfInput = document.getElementById('sdfInput');
    sdfInput.value = settings.sdf === 0 ? sdfInput.max : settings.sdf;
    sdfInput.setAttribute('aria-valuetext', settings.sdf === 0 ? 'Infinite' : `${settings.sdf} times`);
    document.getElementById('dasValue').textContent = `${settings.das} ms`;
    document.getElementById('arrValue').textContent = settings.arr === 0 ? 'INSTANT' : `${settings.arr} ms`;
    document.getElementById('sdfValue').textContent = settings.sdf === 0 ? '∞' : `${settings.sdf}×`;
    document.querySelectorAll('[data-bind]').forEach(button => {
      button.textContent = button.classList.contains('listening') ? 'PRESS A KEY' : formatCode(settings.binds[button.dataset.bind]);
    });
    document.querySelectorAll('[data-bind-label]').forEach(label => {
      label.textContent = formatCode(settings.binds[label.dataset.bindLabel]);
    });
  }

  function stopListening() {
    listeningFor = null;
    document.querySelectorAll('[data-bind].listening').forEach(button => button.classList.remove('listening'));
  }

  function openSettings() {
    releaseAllInputs();
    settingsWasPlaying = state === 'playing';
    if (settingsWasPlaying) togglePause();
    settingsModal.classList.remove('hidden');
    renderSettings();
  }

  function closeSettings() {
    stopListening();
    settingsModal.classList.add('hidden');
    if (settingsWasPlaying && state === 'paused') togglePause();
    settingsWasPlaying = false;
  }

  document.querySelectorAll('[data-open-settings]').forEach(button => button.addEventListener('click', openSettings));
  document.getElementById('closeSettingsButton').addEventListener('click', closeSettings);
  settingsModal.addEventListener('pointerdown', event => { if (event.target === settingsModal) closeSettings(); });
  document.querySelectorAll('[data-preset]').forEach(button => button.addEventListener('click', () => {
    settings.binds = { ...PRESETS[button.dataset.preset] };
    saveSettings();
    renderSettings();
  }));
  document.querySelectorAll('[data-bind]').forEach(button => button.addEventListener('click', () => {
    stopListening();
    listeningFor = button.dataset.bind;
    button.classList.add('listening');
    button.textContent = 'PRESS A KEY';
  }));
  ['das', 'arr', 'sdf'].forEach(name => {
    document.getElementById(`${name}Input`).addEventListener('input', event => {
      const value = Number(event.target.value);
      settings[name] = name === 'sdf' && value === Number(event.target.max) ? 0 : value;
      saveSettings();
      renderSettings();
    });
  });

  fillQueue();
  drawSidePieces();
  renderSettings();
  draw();
})();
