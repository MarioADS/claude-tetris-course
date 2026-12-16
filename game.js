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

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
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
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    updateHUD();
  }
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
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--grid').trim();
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
  ctx.clearRect(0, 0, canvas.width, canvas.height);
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
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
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
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    overlay.classList.remove('hidden');
  }
}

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
  level = 1;
  paused = false;
  gameOver = false;
  dropInterval = 1000;
  dropAccum = 0;
  combo = 0;
  maxCombo = 0;
  hideGameOverRecords();
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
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
  if (e.code === 'KeyP') { togglePause(); return; }
  if (paused || gameOver) return;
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

let savedTheme = null;
try { savedTheme = localStorage.getItem('tetris-theme'); } catch (e) {}
const initialTheme = savedTheme ||
  (window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');

renderStartScreen();
applyTheme(initialTheme);
