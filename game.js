'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#90caf9', // J - pale blue
  '#ffb74d', // L - orange
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
];

const LINE_SCORES = [0, 100, 300, 500, 800];
const MAX_START_LEVEL = 10;
const RESUME_GUARD_MS = 150;

/* ---- Skins ---- */

// Traza un rectángulo redondeado (con arcTo si el navegador no tiene roundRect)
function roundedRectPath(context, x, y, w, h, r) {
  context.beginPath();
  if (context.roundRect) {
    context.roundRect(x, y, w, h, r);
    return;
  }
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

// Textura 4x4 del skin pixel art: 1 = más claro, -1 = más oscuro, 0 = color base
const PIXEL_PATTERN = [
  [ 1,  1,  1,  0],
  [ 1,  0,  0, -1],
  [ 1,  0,  1, -1],
  [ 0, -1, -1, -1],
];

// Cada skin define colors (índices 1-7), drawBlock, grid y background.
// grid / background en null = se usan las variables CSS del tema claro/oscuro.
const SKINS = {
  retro: {
    colors: COLORS,
    grid: null,
    background: null,
    drawBlock(context, px, py, size, color, alpha) {
      context.globalAlpha = alpha;
      context.fillStyle = color;
      context.fillRect(px + 1, py + 1, size - 2, size - 2);
      // highlight
      context.fillStyle = 'rgba(255,255,255,0.12)';
      context.fillRect(px + 1, py + 1, size - 2, 4);
      context.globalAlpha = 1;
    },
  },
  neon: {
    colors: [null, '#00f0ff', '#fff200', '#d400ff', '#39ff14', '#ff1744', '#2979ff', '#ff9100'],
    grid: '#141420',
    background: '#000000',
    drawBlock(context, px, py, size, color, alpha) {
      context.shadowColor = color;
      context.shadowBlur = 12;
      // interior translúcido y borde brillante
      context.globalAlpha = alpha * 0.35;
      context.fillStyle = color;
      context.fillRect(px + 3, py + 3, size - 6, size - 6);
      context.globalAlpha = alpha;
      context.strokeStyle = color;
      context.lineWidth = 2;
      context.strokeRect(px + 3, py + 3, size - 6, size - 6);
      context.shadowBlur = 0;
      context.shadowColor = 'transparent';
      context.globalAlpha = 1;
    },
  },
  pastel: {
    colors: [null, '#a8e6ef', '#fdeaa7', '#d7bde9', '#bfe6c0', '#f6b8b8', '#b9cdf5', '#fdd0a9'],
    grid: '#3d3953',
    background: '#2e2b3f',
    drawBlock(context, px, py, size, color, alpha) {
      context.globalAlpha = alpha;
      context.fillStyle = color;
      roundedRectPath(context, px + 1.5, py + 1.5, size - 3, size - 3, 8);
      context.fill();
      context.fillStyle = 'rgba(255,255,255,0.35)';
      roundedRectPath(context, px + 6, py + 4, size - 12, 6, 3);
      context.fill();
      context.globalAlpha = 1;
    },
  },
  pixel: {
    colors: [null, '#29adff', '#ffcc27', '#9c5fb5', '#00b543', '#e8334f', '#5f7fd6', '#f58a1f'],
    grid: null,
    background: null,
    drawBlock(context, px, py, size, color, alpha) {
      context.globalAlpha = alpha;
      context.fillStyle = color;
      context.fillRect(px + 1, py + 1, size - 2, size - 2);
      const cell = (size - 2) / PIXEL_PATTERN.length;
      for (let r = 0; r < PIXEL_PATTERN.length; r++) {
        for (let c = 0; c < PIXEL_PATTERN[r].length; c++) {
          const tone = PIXEL_PATTERN[r][c];
          if (!tone) continue;
          context.fillStyle = tone > 0 ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.3)';
          context.fillRect(px + 1 + c * cell, py + 1 + r * cell, cell, cell);
        }
      }
      context.globalAlpha = 1;
    },
  },
};

function isValidSkin(name) {
  return Object.prototype.hasOwnProperty.call(SKINS, name);
}

const RECORDS_KEY = 'tetris-records';
const BEST_COMBO_KEY = 'tetris-best-combo';
const MAX_LINES_KEY = 'tetris-max-lines';
const MAX_RECORDS = 5;
const DEFAULT_NAME = 'Jugador';

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const themeBtn = document.getElementById('theme-btn');
const skinSelect = document.getElementById('skin-select');

let skin = SKINS.retro;
const pauseMenu = document.getElementById('pause-menu');
const resumeBtn = document.getElementById('resume-btn');
const pauseRestartBtn = document.getElementById('pause-restart-btn');
const controlsBtn = document.getElementById('controls-btn');
const pauseControls = document.getElementById('pause-controls');
const startLevelSelect = document.getElementById('start-level');

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
let startLevel = loadStartLevel(); // nivel elegido para la próxima partida
let gameStartLevel; // nivel inicial de la partida en curso
let inputBlockedUntil = 0;
let combo, maxCombo; // bloqueos consecutivos que limpian líneas

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * 7) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.max(gameStartLevel, Math.floor(lines / 10) + 1);
    dropInterval = intervalForLevel(level);
    updateHUD();
  }
}

function intervalForLevel(lvl) {
  return Math.max(100, 1000 - (lvl - 1) * 90);
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  const linesBefore = lines;
  clearLines();
  updateCombo(lines - linesBefore);
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  skin.drawBlock(context, x * size, y * size, size, skin.colors[colorIndex], alpha ?? 1);
}

// Pinta el fondo propio del skin (si no tiene, se ve el fondo CSS del canvas)
function clearCanvas(context, target) {
  context.clearRect(0, 0, target.width, target.height);
  if (!skin.background) return;
  context.fillStyle = skin.background;
  context.fillRect(0, 0, target.width, target.height);
}

function drawGrid() {
  ctx.strokeStyle = skin.grid || getComputedStyle(document.documentElement).getPropertyValue('--grid').trim();
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  clearCanvas(ctx, canvas);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  clearCanvas(nextCtx, nextCanvas);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  overlay.classList.remove('hidden');
  showGameOverRecords();
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    hidePauseMenu();
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    showPauseMenu();
  }
}

// ---- Menú de pausa ----

function loadStartLevel() {
  let saved = null;
  try { saved = localStorage.getItem('tetris-start-level'); } catch (e) {}
  const n = Number(saved);
  return Number.isInteger(n) && n >= 1 && n <= MAX_START_LEVEL ? n : 1;
}

function setStartLevel(n) {
  startLevel = n;
  startLevelSelect.value = n;
  try { localStorage.setItem('tetris-start-level', n); } catch (e) {}
}

function showPauseMenu() {
  setControlsVisible(false);
  pauseMenu.classList.remove('hidden');
  resumeBtn.focus();
}

function hidePauseMenu() {
  if (pauseMenu.classList.contains('hidden')) return;
  if (pauseMenu.contains(document.activeElement)) document.activeElement.blur();
  pauseMenu.classList.add('hidden');
  inputBlockedUntil = performance.now() + RESUME_GUARD_MS;
}

function setControlsVisible(visible) {
  pauseControls.classList.toggle('hidden', !visible);
  controlsBtn.setAttribute('aria-expanded', visible);
  controlsBtn.textContent = visible ? 'Ocultar controles' : 'Ver controles';
}

// Teclado dentro del menú: ninguna tecla llega al juego
function handleMenuKey(e) {
  const items = [resumeBtn, pauseRestartBtn, controlsBtn, startLevelSelect];
  const index = items.indexOf(document.activeElement);
  switch (e.code) {
    case 'ArrowUp':
    case 'ArrowDown': {
      e.preventDefault();
      const step = e.code === 'ArrowDown' ? 1 : -1;
      const from = index === -1 && step === -1 ? 0 : index;
      items[(from + step + items.length) % items.length].focus();
      break;
    }
    case 'ArrowLeft':
    case 'ArrowRight': {
      if (index !== -1) e.preventDefault(); // fuera del menú: comportamiento nativo
      if (document.activeElement !== startLevelSelect) break;
      const n = startLevel + (e.code === 'ArrowRight' ? 1 : -1);
      if (n >= 1 && n <= MAX_START_LEVEL) setStartLevel(n);
      break;
    }
    case 'Enter':
    case 'NumpadEnter':
      if (index === -1) break; // foco fuera del menú: comportamiento nativo
      e.preventDefault();
      if (e.repeat) break;
      if (items[index] === startLevelSelect) {
        try { startLevelSelect.showPicker(); } catch (err) {} // sin soporte quedan ← →
      } else {
        items[index].click();
      }
      break;
    case 'Space':
      // Space es la caída: no debe activar opciones del menú por accidente
      if (index !== -1 || document.activeElement === document.body) e.preventDefault();
      break;
  }
}

// Con ratón (detail > 0) se quita el foco para que Space/Enter no repitan la acción;
// con teclado se conserva para poder seguir navegando.
function onMenuClick(button, action) {
  button.addEventListener('click', e => {
    if (e.detail > 0) button.blur();
    action();
  });
}

for (let n = 1; n <= MAX_START_LEVEL; n++) startLevelSelect.add(new Option(n, n));
startLevelSelect.value = startLevel;
startLevelSelect.addEventListener('change', () => setStartLevel(Number(startLevelSelect.value)));
onMenuClick(resumeBtn, togglePause);
onMenuClick(pauseRestartBtn, init);
onMenuClick(controlsBtn, () => setControlsVisible(pauseControls.classList.contains('hidden')));

// Firefox activa los botones en el keyup de Space, así que también se cancela
pauseMenu.addEventListener('keyup', e => {
  if (e.code === 'Space') e.preventDefault();
});

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  if (gameOver) return; // endGame() fue llamado durante este frame: no reanudar el bucle
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  gameStartLevel = startLevel;
  level = gameStartLevel;
  paused = false;
  gameOver = false;
  dropInterval = intervalForLevel(level);
  dropAccum = 0;
  combo = 0;
  maxCombo = 0;
  hideGameOverRecords();
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  hidePauseMenu();
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

/* ---- Tabla de récords ---- */

const startScreen = document.getElementById('start-screen');
const startBtn = document.getElementById('start-btn');
const startRecordsEl = document.getElementById('start-records');
const startStatsEl = document.getElementById('start-stats');
const clearRecordsBtn = document.getElementById('clear-records-btn');
const gameOverRecordsEl = document.getElementById('gameover-records');
const recordMessageEl = document.getElementById('record-message');
const recordForm = document.getElementById('record-form');
const recordNameInput = document.getElementById('record-name');
const gameOverTableEl = document.getElementById('gameover-table');
const gameOverStatsEl = document.getElementById('gameover-stats');

let pendingRecord = null; // récord de la partida terminada, aún sin guardar

function toCount(value) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
}

// Lee el Top 5 descartando cualquier dato corrupto
function loadRecords() {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(RECORDS_KEY)); } catch (e) {}
  if (!Array.isArray(data)) return [];
  return data
    .filter(r => r && toCount(r.score))
    .map(r => ({
      name: typeof r.name === 'string' && r.name.trim() ? r.name.slice(0, 12) : DEFAULT_NAME,
      score: toCount(r.score),
      lines: toCount(r.lines),
      level: toCount(r.level) || 1,
      date: typeof r.date === 'string' ? r.date : '',
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_RECORDS);
}

function loadStat(key) {
  try { return toCount(localStorage.getItem(key)); } catch (e) { return 0; }
}

function saveStat(key, value) {
  if (value <= loadStat(key)) return;
  try { localStorage.setItem(key, String(value)); } catch (e) {}
}

// Se llama en cada bloqueo. Las marcas se guardan al momento para no perderlas al reiniciar
function updateCombo(cleared) {
  combo = cleared ? combo + 1 : 0;
  maxCombo = Math.max(maxCombo, combo);
  saveStat(BEST_COMBO_KEY, maxCombo);
  saveStat(MAX_LINES_KEY, lines);
}

// Posición (desde 0) que ocuparía la puntuación en el Top 5, o -1 si no entra
function recordRank(records, points) {
  if (points <= 0) return -1;
  const rank = records.filter(r => r.score >= points).length;
  return rank < MAX_RECORDS ? rank : -1;
}

function renderRecords(container, records, highlight) {
  container.textContent = '';
  if (!records.length) {
    const empty = document.createElement('p');
    empty.className = 'records-empty';
    empty.textContent = 'Todavía no hay récords';
    container.appendChild(empty);
    return;
  }
  const table = document.createElement('table');
  table.className = 'records-table';
  const addRow = (cells, tag) => {
    const tr = document.createElement('tr');
    for (const text of cells) {
      const cell = document.createElement(tag);
      cell.textContent = text;
      tr.appendChild(cell);
    }
    table.appendChild(tr);
    return tr;
  };
  addRow(['#', 'Nombre', 'Puntos', 'Líneas', 'Nivel', 'Fecha'], 'th');
  records.forEach((r, i) => {
    const date = new Date(r.date);
    const tr = addRow([
      i + 1,
      r.name,
      r.score.toLocaleString(),
      r.lines,
      r.level,
      Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('es'),
    ], 'td');
    if (i === highlight) tr.classList.add('highlight');
  });
  container.appendChild(table);
}

function statsText() {
  return `Mejor combo: ${loadStat(BEST_COMBO_KEY)} · Líneas máximas: ${loadStat(MAX_LINES_KEY)}`;
}

function renderStartScreen() {
  renderRecords(startRecordsEl, loadRecords());
  startStatsEl.textContent = statsText();
}

function showGameOverRecords() {
  const records = loadRecords();
  const rank = recordRank(records, score);
  pendingRecord = rank < 0 ? null : { score, lines, level, date: new Date().toISOString() };
  gameOverStatsEl.textContent = statsText();
  recordMessageEl.textContent = pendingRecord ? `¡Entraste en el Top ${MAX_RECORDS}! Puesto #${rank + 1}` : '';
  recordForm.classList.toggle('hidden', !pendingRecord);
  gameOverTableEl.classList.toggle('hidden', !!pendingRecord);
  if (pendingRecord) {
    recordNameInput.value = DEFAULT_NAME;
    // diferido: la tecla que terminó la partida no debe actuar sobre el campo
    setTimeout(() => {
      recordNameInput.focus();
      recordNameInput.select();
    }, 0);
  } else {
    renderRecords(gameOverTableEl, records);
  }
  gameOverRecordsEl.classList.remove('hidden');
}

function hideGameOverRecords() {
  pendingRecord = null;
  gameOverRecordsEl.classList.add('hidden');
}

recordForm.addEventListener('submit', e => {
  e.preventDefault();
  if (!pendingRecord) return;
  const name = recordNameInput.value.trim().slice(0, 12) || DEFAULT_NAME;
  const entry = { name, ...pendingRecord };
  const records = loadRecords();
  const rank = recordRank(records, entry.score);
  if (rank >= 0) {
    records.splice(rank, 0, entry);
    records.length = Math.min(records.length, MAX_RECORDS);
    try { localStorage.setItem(RECORDS_KEY, JSON.stringify(records)); } catch (err) {}
  }
  pendingRecord = null;
  if (rank < 0) recordMessageEl.textContent = ''; // otra pestaña llenó el Top 5 mientras tanto
  recordForm.classList.add('hidden');
  renderRecords(gameOverTableEl, records, rank);
  gameOverTableEl.classList.remove('hidden');
});

// Evita que las teclas de juego aún pulsadas al terminar la partida alteren el nombre
recordNameInput.addEventListener('keydown', e => {
  const heldKey = e.repeat && e.code !== 'Backspace' && e.code !== 'Delete';
  const leadingSpace = e.code === 'Space' && recordNameInput.selectionStart === 0;
  if (heldKey || leadingSpace) e.preventDefault();
});

startBtn.addEventListener('click', () => {
  startBtn.blur();
  startScreen.classList.add('hidden');
  init();
});

clearRecordsBtn.addEventListener('click', () => {
  clearRecordsBtn.blur();
  if (!confirm('¿Borrar todos los récords?')) return;
  try {
    [RECORDS_KEY, BEST_COMBO_KEY, MAX_LINES_KEY].forEach(key => localStorage.removeItem(key));
  } catch (e) {}
  renderStartScreen();
});

document.addEventListener('keydown', e => {
  if (!current || e.target.tagName === 'INPUT') return; // pantalla de inicio o campo de texto
  if (e.ctrlKey || e.metaKey || e.altKey) return; // atajos del navegador (p. ej. Cmd+P)
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (!e.repeat) togglePause();
    return;
  }
  if (paused) { handleMenuKey(e); return; }
  if (gameOver) return;
  if (performance.now() < inputBlockedUntil) {
    if (e.code === 'Space') e.preventDefault();
    return;
  }
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeBtn.textContent = theme === 'light' ? '🌙 Modo oscuro' : '☀️ Modo claro';
  if (current) draw(); // redibuja la cuadrícula también en pausa / game over
}

themeBtn.addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  try { localStorage.setItem('tetris-theme', theme); } catch (e) {}
  applyTheme(theme);
  themeBtn.blur(); // evita que Space/Enter vuelvan a activar el botón
});

function applySkin(name) {
  skin = SKINS[name];
  skinSelect.value = name;
  // redibuja sin recargar, también en pausa / game over
  if (current) {
    draw();
    drawNext();
  }
}

skinSelect.addEventListener('change', () => {
  const name = skinSelect.value;
  try { localStorage.setItem('tetris-skin', name); } catch (e) {}
  applySkin(name);
  skinSelect.blur();
});

// Las teclas del juego no deben cambiar el skin si el selector tiene el foco
// (flechas, Space o la búsqueda por letra, p. ej. P → "Pastel")
skinSelect.addEventListener('keydown', e => {
  if (e.code === 'Tab') return;
  if (e.code === 'KeyP' || (current && !paused && !gameOver)) {
    e.preventDefault();
    skinSelect.blur();
  }
});

let savedSkin = null;
try { savedSkin = localStorage.getItem('tetris-skin'); } catch (e) {}
applySkin(isValidSkin(savedSkin) ? savedSkin : 'retro');

let savedTheme = null;
try { savedTheme = localStorage.getItem('tetris-theme'); } catch (e) {}
const initialTheme = savedTheme ||
  (window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');

renderStartScreen();
applyTheme(initialTheme);
