import {
  ChessEngine,
  WHITE, BLACK,
  PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, NO_PIECE,
  STARTPOS_FEN,
  moveFrom, moveTo, movePromo, moveToUci, sqToAlg
} from './chess-core.js';

// Crisp inline SVG Staunton chess pieces (zero external dependencies)
function pieceSvg(p) {
  if (p < 0) return '';
  const isW = p < 6;
  const pt = isW ? p : p - 6;
  const fill = isW ? '#f7f4eb' : '#24292f';
  const stroke = isW ? '#22262b' : '#0b0d10';
  const detail = isW ? '#22262b' : '#c8d1dc';

  switch (pt) {
    case PAWN:
      return `<svg viewBox="0 0 45 45" xmlns="http://www.w3.org/2000/svg">
        <path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
          fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round"/>
      </svg>`;
    case KNIGHT:
      return `<svg viewBox="0 0 45 45" xmlns="http://www.w3.org/2000/svg">
        <g fill="none" fill-rule="evenodd" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" fill="${fill}"/>
          <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" fill="${fill}"/>
          <circle cx="9.5" cy="25.5" r=".7" fill="${detail}" stroke="none"/>
          <path d="M14.933 15.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5z" fill="${detail}" stroke="none"/>
        </g>
      </svg>`;
    case BISHOP:
      return `<svg viewBox="0 0 45 45" xmlns="http://www.w3.org/2000/svg">
        <g fill="none" fill-rule="evenodd" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.35.49-2.32.47-3-.5 1.35-1.94 3-2 3-2z" fill="${fill}"/>
          <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" fill="${fill}"/>
          <path d="M25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z" fill="${fill}"/>
          <path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" stroke="${detail}" stroke-width="1.5"/>
        </g>
      </svg>`;
    case ROOK:
      return `<svg viewBox="0 0 45 45" xmlns="http://www.w3.org/2000/svg">
        <g fill="${fill}" fill-rule="evenodd" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5"/>
          <path d="M34 14l-3 3H14l-3-3"/>
          <path d="M31 17v12.5H14V17"/>
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/>
          <path d="M11 14h23" fill="none" stroke="${detail}" stroke-width="1.4"/>
        </g>
      </svg>`;
    case QUEEN:
      return `<svg viewBox="0 0 45 45" xmlns="http://www.w3.org/2000/svg">
        <g fill="${fill}" fill-rule="evenodd" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z"/>
          <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/>
          <circle cx="6" cy="12" r="2"/>
          <circle cx="14" cy="9" r="2"/>
          <circle cx="22.5" cy="8" r="2"/>
          <circle cx="31" cy="9" r="2"/>
          <circle cx="39" cy="12" r="2"/>
          <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none" stroke="${detail}" stroke-width="1.3"/>
        </g>
      </svg>`;
    case KING:
      return `<svg viewBox="0 0 45 45" xmlns="http://www.w3.org/2000/svg">
        <g fill="none" fill-rule="evenodd" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22.5 11.63V6M20 8h5" stroke="${stroke}"/>
          <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" fill="${fill}"/>
          <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" fill="${fill}"/>
          <path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0" stroke="${detail}" stroke-width="1.3"/>
        </g>
      </svg>`;
    default:
      return '';
  }
}

const PIECE_VALUES = [1, 3, 3, 5, 9, 0];

// DOM references
const boardEl = document.getElementById('board');
const overlaySvg = document.getElementById('overlaySvg');
const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');
const evalFill = document.getElementById('evalFill');
const evalLabel = document.getElementById('evalLabel');
const gameBanner = document.getElementById('gameBanner');
const topPlayerName = document.getElementById('topPlayerName');
const bottomPlayerName = document.getElementById('bottomPlayerName');
const topColorDot = document.getElementById('topColorDot');
const bottomColorDot = document.getElementById('bottomColorDot');
const topCaptured = document.getElementById('topCaptured');
const bottomCaptured = document.getElementById('bottomCaptured');
const topAdv = document.getElementById('topAdv');
const bottomAdv = document.getElementById('bottomAdv');

const modeSelect = document.getElementById('modeSelect');
const timeSelect = document.getElementById('timeSelect');
const btnNew = document.getElementById('btnNew');
const btnUndo = document.getElementById('btnUndo');
const btnFlip = document.getElementById('btnFlip');
const btnHint = document.getElementById('btnHint');
const btnAnalyze = document.getElementById('btnAnalyze');
const btnStop = document.getElementById('btnStop');
const btnCopyPgn = document.getElementById('btnCopyPgn');
const btnCopyFen = document.getElementById('btnCopyFen');
const btnLoadFen = document.getElementById('btnLoadFen');
const fenInput = document.getElementById('fenInput');
const moveListEl = document.getElementById('moveList');
const promoModal = document.getElementById('promoModal');
const promoChoices = document.getElementById('promoChoices');

const mScore = document.getElementById('mScore');
const mDepth = document.getElementById('mDepth');
const mNodes = document.getElementById('mNodes');
const mNps = document.getElementById('mNps');
const mStatic = document.getElementById('mStatic');
const mHash = document.getElementById('mHash');
const pvLine = document.getElementById('pvLine');
const bucketBadge = document.getElementById('bucketBadge');

// Game state
const uiEngine = new ChessEngine(null);
let startFen = STARTPOS_FEN;
let moveHistory = []; // { uci, san, from, to, fen, side }
let viewIndex = -1;   // -1 means live head (moveHistory.length - 1)
let flipped = false;
let selectedSq = -1;
let legalForSelected = [];
let lastMove = null;  // { from, to }
let hintArrow = null; // { from, to }
let pendingPromo = null;
let dragState = null;

// Worker state
let worker = null;
let workerReady = false;
let isThinking = false;
let activeSearchId = 0;
let searchPurpose = 'move'; // 'move' | 'hint' | 'analyze'
let eveTimer = null;

function initWorker() {
  worker = new Worker('./engine-worker.js', { type: 'module' });
  worker.onmessage = (e) => {
    const msg = e.data || {};
    if (msg.type === 'ready') {
      workerReady = true;
      setStatus('ready', `Neural Engine Ready (${Math.round(msg.weights.bytes / 1024)} KB)`);
      requestStaticEval();
      maybeTriggerEngine();
    } else if (msg.type === 'eval') {
      updateStaticEval(msg);
    } else if (msg.type === 'info') {
      if (msg.searchId !== activeSearchId) return;
      updateTelemetry(msg);
    } else if (msg.type === 'bestmove') {
      if (msg.searchId !== activeSearchId) return;
      isThinking = false;
      btnStop.disabled = true;
      setStatus('ready', 'Neural Engine Ready');
      updateTelemetry(msg);

      if (searchPurpose === 'hint' && msg.uci && msg.uci !== '0000') {
        hintArrow = { from: msg.from, to: msg.to };
        drawOverlay();
      } else if (searchPurpose === 'move' && msg.uci && msg.uci !== '0000') {
        const legal = uiEngine.generateLegalMoves();
        const found = legal.find(
          (m) => moveFrom(m) === msg.from && moveTo(m) === msg.to && movePromo(m) === msg.promo
        );
        if (found) {
          applyMove(found, true);
        }
      }
    } else if (msg.type === 'error') {
      isThinking = false;
      btnStop.disabled = true;
      setStatus('error', `Error: ${msg.message}`);
    }
  };
  worker.postMessage({ type: 'init', weightsUrl: './weights.nnue' });
}

function setStatus(state, text) {
  statusDot.className = 'status-dot ' + state;
  statusText.textContent = text;
}

function formatScore(cp, mate, stmForDisplay) {
  // Always display from White's perspective
  const sign = stmForDisplay === WHITE ? 1 : -1;
  if (mate !== null && mate !== undefined) {
    const wm = mate * sign;
    return (wm > 0 ? '+M' : '-M') + Math.abs(wm);
  }
  const wcp = cp * sign;
  const val = (wcp / 100).toFixed(2);
  return wcp > 0 ? '+' + val : val;
}

function updateEvalBar(whiteCp, whiteMate) {
  let pct = 50;
  let label = '0.0';
  if (whiteMate !== null && whiteMate !== undefined) {
    pct = whiteMate > 0 ? 100 : 0;
    label = (whiteMate > 0 ? 'M' : '-M') + Math.abs(whiteMate);
  } else {
    // Smooth sigmoid mapping for eval bar
    pct = 50 + 50 * (2 / (1 + Math.exp(-whiteCp / 260)) - 1);
    pct = Math.max(2, Math.min(98, pct));
    const pawns = (whiteCp / 100).toFixed(1);
    label = whiteCp > 0 ? `+${pawns}` : pawns;
  }
  evalFill.style.height = `${pct}%`;
  evalLabel.textContent = label;
  evalLabel.classList.toggle('dark-side', pct < 18);
}

function updateStaticEval(info) {
  bucketBadge.textContent = `Bucket ${info.bucket + 1}/8 · ${info.pieceCount} pcs`;
  const val = (info.whiteCp / 100).toFixed(2);
  mStatic.textContent = info.whiteCp > 0 ? `+${val}` : val;
  if (!isThinking && moveHistory.length === 0) {
    updateEvalBar(info.whiteCp, null);
  }
}

function updateTelemetry(info) {
  const stm = uiEngine.side;
  const whiteCp = stm === WHITE ? info.score : -info.score;
  const whiteMate = info.mate !== null && info.mate !== undefined
    ? (stm === WHITE ? info.mate : -info.mate)
    : null;
  mScore.textContent = formatScore(info.score, info.mate, stm);
  mDepth.textContent = `${info.depth}/${info.seldepth}`;
  mNodes.textContent = formatCount(info.nodes);
  mNps.textContent = `${formatCount(info.nps)}/s`;
  mHash.textContent = `${(info.hashfull / 10).toFixed(1)}%`;
  if (info.bucket !== undefined) {
    bucketBadge.textContent = `Bucket ${info.bucket + 1}/8`;
  }
  pvLine.textContent = info.pv && info.pv.length ? info.pv.join(' ') : '—';
  updateEvalBar(whiteCp, whiteMate);
}

function formatCount(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'k';
  return String(n);
}

function requestStaticEval() {
  if (!workerReady) return;
  worker.postMessage({ type: 'eval', fen: uiEngine.getFen() });
}

function stopSearch() {
  if (eveTimer) {
    clearTimeout(eveTimer);
    eveTimer = null;
  }
  if (isThinking && worker) {
    activeSearchId++;
    worker.postMessage({ type: 'stop' });
    isThinking = false;
    btnStop.disabled = true;
    setStatus('ready', 'Stopped');
  }
}

function startSearch(purpose) {
  if (!workerReady) return;
  const status = uiEngine.getGameStatus();
  if (status.over) return;
  stopSearch();
  searchPurpose = purpose;
  isThinking = true;
  activeSearchId++;
  btnStop.disabled = false;
  setStatus('thinking', purpose === 'hint' ? 'Finding hint…' : purpose === 'analyze' ? 'Analyzing…' : 'Thinking…');

  const moves = moveHistory.map((m) => m.uci);
  worker.postMessage({
    type: 'search',
    searchId: activeSearchId,
    startFen,
    moves,
    fen: uiEngine.getFen(),
    timeMs: parseInt(timeSelect.value, 10) || 1500,
    maxDepth: 40
  });
}

function isHumanTurn() {
  const mode = modeSelect.value;
  if (mode === 'analysis') return true;
  if (mode === 'eve') return false;
  if (mode === 'white') return uiEngine.side === WHITE;
  if (mode === 'black') return uiEngine.side === BLACK;
  return false;
}

function maybeTriggerEngine() {
  if (!workerReady) return;
  if (viewIndex !== -1 && viewIndex !== moveHistory.length - 1) return;
  const status = uiEngine.getGameStatus();
  if (status.over) return;
  const mode = modeSelect.value;
  if (mode === 'eve') {
    eveTimer = setTimeout(() => startSearch('move'), 220);
  } else if ((mode === 'white' && uiEngine.side === BLACK) || (mode === 'black' && uiEngine.side === WHITE)) {
    eveTimer = setTimeout(() => startSearch('move'), 120);
  }
}

function applyMove(m, fromEngine = false) {
  const san = uiEngine.moveToSan(m);
  const uci = moveToUci(m);
  const from = moveFrom(m);
  const to = moveTo(m);
  const sideMoved = uiEngine.side;
  uiEngine.makeMove(m);

  // If browsing history and human plays, truncate future
  if (viewIndex !== -1 && viewIndex < moveHistory.length - 1) {
    moveHistory = moveHistory.slice(0, viewIndex + 1);
  }
  moveHistory.push({ uci, san, from, to, fen: uiEngine.getFen(), side: sideMoved });
  viewIndex = -1;
  lastMove = { from, to };
  hintArrow = null;
  selectedSq = -1;
  legalForSelected = [];

  renderAll();
  if (!fromEngine) requestStaticEval();
  maybeTriggerEngine();
}

function getDisplayedEngine() {
  if (viewIndex === -1 || viewIndex === moveHistory.length - 1) {
    return uiEngine;
  }
  const tmp = new ChessEngine(null);
  tmp.setFen(viewIndex < 0 ? startFen : moveHistory[viewIndex].fen);
  return tmp;
}

function computeCaptured(eng) {
  const startCounts = [8, 2, 2, 2, 1, 1, 8, 2, 2, 2, 1, 1];
  const cur = new Array(12).fill(0);
  for (let sq = 0; sq < 64; sq++) {
    const p = eng.board[sq];
    if (p >= 0) cur[p]++;
  }
  const capByW = []; // black pieces captured by white
  const capByB = []; // white pieces captured by black
  let wMat = 0, bMat = 0;
  for (let pt = 4; pt >= 0; pt--) {
    wMat += cur[pt] * PIECE_VALUES[pt];
    bMat += cur[6 + pt] * PIECE_VALUES[pt];
    const diffB = startCounts[6 + pt] - cur[6 + pt];
    for (let i = 0; i < diffB; i++) capByW.push(6 + pt);
    const diffW = startCounts[pt] - cur[pt];
    for (let i = 0; i < diffW; i++) capByB.push(pt);
  }
  return { capByW, capByB, diff: wMat - bMat };
}

function renderPlayerStrips(eng) {
  const mode = modeSelect.value;
  const wLabel = mode === 'eve' ? 'Engine (White)' : mode === 'black' ? 'Engine (White)' : 'You (White)';
  const bLabel = mode === 'eve' ? 'Engine (Black)' : mode === 'white' ? 'Engine (Black)' : 'You (Black)';

  const topIsWhite = flipped;
  topPlayerName.textContent = topIsWhite ? wLabel : bLabel;
  bottomPlayerName.textContent = topIsWhite ? bLabel : wLabel;
  topColorDot.className = 'piece-dot ' + (topIsWhite ? 'white-dot' : 'black-dot');
  bottomColorDot.className = 'piece-dot ' + (topIsWhite ? 'black-dot' : 'white-dot');

  const { capByW, capByB, diff } = computeCaptured(eng);
  const wHtml = capByW.map((p) => pieceSvg(p)).join('');
  const bHtml = capByB.map((p) => pieceSvg(p)).join('');
  topCaptured.innerHTML = topIsWhite ? wHtml : bHtml;
  bottomCaptured.innerHTML = topIsWhite ? bHtml : wHtml;

  const wAdv = diff > 0 ? `+${diff}` : '';
  const bAdv = diff < 0 ? `+${-diff}` : '';
  topAdv.textContent = topIsWhite ? wAdv : bAdv;
  bottomAdv.textContent = topIsWhite ? bAdv : wAdv;
}

function renderBoard() {
  const eng = getDisplayedEngine();
  const inChk = eng.inCheck(eng.side);
  const chkSq = inChk ? eng.kingSq[eng.side] : -1;
  const activeLast = viewIndex === -1
    ? lastMove
    : (viewIndex >= 0 && moveHistory[viewIndex] ? { from: moveHistory[viewIndex].from, to: moveHistory[viewIndex].to } : null);

  boardEl.innerHTML = '';
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const rank = flipped ? row : 7 - row;
      const file = flipped ? 7 - col : col;
      const sq = rank * 8 + file;
      const isLight = (rank + file) % 2 === 1;

      const sqEl = document.createElement('div');
      sqEl.className = 'sq ' + (isLight ? 'light' : 'dark');
      sqEl.dataset.sq = String(sq);

      if (activeLast && (sq === activeLast.from || sq === activeLast.to)) {
        sqEl.classList.add('last-move');
      }
      if (sq === selectedSq) sqEl.classList.add('selected');
      if (sq === chkSq) sqEl.classList.add('in-check');

      const matching = legalForSelected.filter((m) => moveTo(m) === sq);
      if (matching.length > 0) {
        sqEl.classList.add(eng.board[sq] !== NO_PIECE ? 'legal-cap' : 'legal-dot');
      }

      if (col === 0) {
        const rl = document.createElement('span');
        rl.className = 'coord-rank';
        rl.textContent = String(rank + 1);
        sqEl.appendChild(rl);
      }
      if (row === 7) {
        const fl = document.createElement('span');
        fl.className = 'coord-file';
        fl.textContent = String.fromCharCode(97 + file);
        sqEl.appendChild(fl);
      }

      const p = eng.board[sq];
      if (p !== NO_PIECE) {
        const pEl = document.createElement('div');
        pEl.className = 'piece';
        pEl.innerHTML = pieceSvg(p);
        sqEl.appendChild(pEl);
      }

      boardEl.appendChild(sqEl);
    }
  }
  renderPlayerStrips(eng);
  drawOverlay();
}

function sqCenterSvg(sq) {
  const rank = sq >>> 3;
  const file = sq & 7;
  const col = flipped ? 7 - file : file;
  const row = flipped ? rank : 7 - rank;
  return { x: col * 100 + 50, y: row * 100 + 50 };
}

function drawOverlay() {
  if (!hintArrow) {
    overlaySvg.innerHTML = '';
    return;
  }
  const a = sqCenterSvg(hintArrow.from);
  const b = sqCenterSvg(hintArrow.to);
  overlaySvg.innerHTML = `
    <defs>
      <marker id="hintHead" markerWidth="6" markerHeight="6" refX="4.5" refY="3" orient="auto">
        <path d="M0,0 L6,3 L0,6 Z" fill="rgba(63,185,132,0.92)"/>
      </marker>
    </defs>
    <line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"
          stroke="rgba(63,185,132,0.85)" stroke-width="14" stroke-linecap="round"
          marker-end="url(#hintHead)"/>
  `;
}

function renderMoveList() {
  if (moveHistory.length === 0) {
    moveListEl.innerHTML = '<div class="empty-hint">Make a move to start playing.</div>';
    return;
  }
  const activeIdx = viewIndex === -1 ? moveHistory.length - 1 : viewIndex;
  let html = '';
  for (let i = 0; i < moveHistory.length; i += 2) {
    const moveNum = Math.floor(i / 2) + 1;
    html += `<div class="move-num">${moveNum}.</div>`;
    const wm = moveHistory[i];
    html += `<div class="move-cell ${i === activeIdx ? 'active' : ''}" data-idx="${i}">${wm.san}</div>`;
    if (i + 1 < moveHistory.length) {
      const bm = moveHistory[i + 1];
      html += `<div class="move-cell ${i + 1 === activeIdx ? 'active' : ''}" data-idx="${i + 1}">${bm.san}</div>`;
    } else {
      html += '<div></div>';
    }
  }
  moveListEl.innerHTML = html;
  moveListEl.scrollTop = moveListEl.scrollHeight;
}

function renderBanner() {
  const eng = getDisplayedEngine();
  const status = eng.getGameStatus();
  if (status.over) {
    gameBanner.classList.add('over');
    if (status.result === '1/2-1/2') {
      gameBanner.textContent = `Draw — ${status.reason}`;
    } else {
      const winner = status.result === '1-0' ? 'White' : 'Black';
      gameBanner.textContent = `Game Over — ${winner} wins by ${status.reason}`;
    }
  } else {
    gameBanner.classList.remove('over');
    const sideStr = eng.side === WHITE ? 'White' : 'Black';
    const chk = eng.inCheck(eng.side) ? ' (in check)' : '';
    const browsing = viewIndex !== -1 && viewIndex !== moveHistory.length - 1 ? ' · Reviewing history' : '';
    gameBanner.textContent = `${sideStr} to move${chk}${browsing}`;
  }
}

function renderAll() {
  renderBoard();
  renderMoveList();
  renderBanner();
  fenInput.value = getDisplayedEngine().getFen();
}

function canInteract() {
  if (viewIndex !== -1 && viewIndex !== moveHistory.length - 1) return false;
  if (uiEngine.getGameStatus().over) return false;
  return isHumanTurn() && !isThinking;
}

function handleMoveAttempt(fromSq, toSq) {
  const legal = uiEngine.generateLegalMoves();
  const matches = legal.filter((m) => moveFrom(m) === fromSq && moveTo(m) === toSq);
  if (matches.length === 0) return false;

  if (matches.length > 1 && movePromo(matches[0]) >= 0) {
    pendingPromo = matches;
    showPromoModal(uiEngine.side);
    return true;
  }
  applyMove(matches[0], false);
  return true;
}

function showPromoModal(color) {
  const opts = [QUEEN, ROOK, BISHOP, KNIGHT];
  promoChoices.innerHTML = opts.map((pt) => {
    const p = color * 6 + pt;
    return `<button class="promo-btn" data-pt="${pt}">${pieceSvg(p)}</button>`;
  }).join('');
  promoModal.classList.remove('hidden');
}

promoChoices.addEventListener('click', (e) => {
  const btn = e.target.closest('.promo-btn');
  if (!btn || !pendingPromo) return;
  const pt = parseInt(btn.dataset.pt, 10);
  const chosen = pendingPromo.find((m) => movePromo(m) === pt);
  promoModal.classList.add('hidden');
  pendingPromo = null;
  if (chosen) applyMove(chosen, false);
});

// Pointer drag-and-drop & click-to-move
function sqFromPoint(clientX, clientY) {
  const rect = boardEl.getBoundingClientRect();
  if (clientX < rect.left || clientX >= rect.right || clientY < rect.top || clientY >= rect.bottom) return -1;
  const col = Math.floor(((clientX - rect.left) / rect.width) * 8);
  const row = Math.floor(((clientY - rect.top) / rect.height) * 8);
  const rank = flipped ? row : 7 - row;
  const file = flipped ? 7 - col : col;
  return rank * 8 + file;
}

boardEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !canInteract()) return;
  const sq = sqFromPoint(e.clientX, e.clientY);
  if (sq < 0) return;

  // If clicking a legal target of already-selected piece
  if (selectedSq >= 0 && sq !== selectedSq) {
    if (handleMoveAttempt(selectedSq, sq)) return;
  }

  const p = uiEngine.board[sq];
  const isOwn = p !== NO_PIECE && (p < 6 ? WHITE : BLACK) === uiEngine.side;
  if (!isOwn) {
    selectedSq = -1;
    legalForSelected = [];
    renderBoard();
    return;
  }

  selectedSq = sq;
  legalForSelected = uiEngine.generateLegalMoves().filter((m) => moveFrom(m) === sq);
  renderBoard();

  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost';
  ghost.innerHTML = pieceSvg(p);
  ghost.style.left = `${e.clientX}px`;
  ghost.style.top = `${e.clientY}px`;
  document.body.appendChild(ghost);
  dragState = { fromSq: sq, ghost, startX: e.clientX, startY: e.clientY, moved: false };
});

window.addEventListener('pointermove', (e) => {
  if (!dragState) return;
  dragState.ghost.style.left = `${e.clientX}px`;
  dragState.ghost.style.top = `${e.clientY}px`;
  if (Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY) > 6) {
    dragState.moved = true;
  }
});

window.addEventListener('pointerup', (e) => {
  if (!dragState) return;
  const { fromSq, ghost, moved } = dragState;
  ghost.remove();
  dragState = null;
  if (moved) {
    const toSq = sqFromPoint(e.clientX, e.clientY);
    if (toSq >= 0 && toSq !== fromSq) {
      handleMoveAttempt(fromSq, toSq);
    }
  }
});

moveListEl.addEventListener('click', (e) => {
  const cell = e.target.closest('.move-cell');
  if (!cell) return;
  const idx = parseInt(cell.dataset.idx, 10);
  viewIndex = idx === moveHistory.length - 1 ? -1 : idx;
  selectedSq = -1;
  legalForSelected = [];
  hintArrow = null;
  renderAll();
});

// Controls
function newGame(fen = STARTPOS_FEN) {
  stopSearch();
  startFen = fen;
  uiEngine.setFen(fen);
  moveHistory = [];
  viewIndex = -1;
  lastMove = null;
  hintArrow = null;
  selectedSq = -1;
  legalForSelected = [];
  mScore.textContent = '0.00';
  mDepth.textContent = '—';
  mNodes.textContent = '—';
  mNps.textContent = '—';
  mHash.textContent = '—';
  pvLine.textContent = '—';
  if (modeSelect.value === 'black') flipped = true;
  else if (modeSelect.value === 'white') flipped = false;
  if (workerReady) {
    worker.postMessage({ type: 'newgame', fen });
  }
  renderAll();
  maybeTriggerEngine();
}

btnNew.addEventListener('click', () => newGame(STARTPOS_FEN));

btnUndo.addEventListener('click', () => {
  stopSearch();
  if (moveHistory.length === 0) return;
  const mode = modeSelect.value;
  let popCount = 1;
  if ((mode === 'white' || mode === 'black') && moveHistory.length >= 2) {
    const humanColor = mode === 'white' ? WHITE : BLACK;
    if (uiEngine.side === humanColor) popCount = 2;
  }
  moveHistory = moveHistory.slice(0, Math.max(0, moveHistory.length - popCount));
  uiEngine.setFen(startFen);
  for (const hm of moveHistory) {
    const f = (hm.uci.charCodeAt(1) - 49) * 8 + (hm.uci.charCodeAt(0) - 97);
    const t = (hm.uci.charCodeAt(3) - 49) * 8 + (hm.uci.charCodeAt(2) - 97);
    const pr = hm.uci.length > 4 ? { n: 1, b: 2, r: 3, q: 4 }[hm.uci[4]] : -1;
    const legal = uiEngine.generateLegalMoves();
    const m = legal.find((lm) => moveFrom(lm) === f && moveTo(lm) === t && movePromo(lm) === pr);
    if (m) uiEngine.makeMove(m);
  }
  viewIndex = -1;
  lastMove = moveHistory.length ? { from: moveHistory[moveHistory.length - 1].from, to: moveHistory[moveHistory.length - 1].to } : null;
  hintArrow = null;
  selectedSq = -1;
  legalForSelected = [];
  renderAll();
  requestStaticEval();
});

btnFlip.addEventListener('click', () => {
  flipped = !flipped;
  renderBoard();
});

btnHint.addEventListener('click', () => {
  if (!workerReady || isThinking) return;
  startSearch('hint');
});

btnAnalyze.addEventListener('click', () => {
  if (!workerReady) return;
  startSearch('analyze');
});

btnStop.addEventListener('click', () => {
  stopSearch();
});

modeSelect.addEventListener('change', () => {
  stopSearch();
  if (modeSelect.value === 'black') flipped = true;
  else if (modeSelect.value === 'white') flipped = false;
  renderBoard();
  maybeTriggerEngine();
});

btnCopyFen.addEventListener('click', () => {
  navigator.clipboard?.writeText(fenInput.value);
  btnCopyFen.textContent = 'Copied!';
  setTimeout(() => (btnCopyFen.textContent = 'Copy'), 1200);
});

btnLoadFen.addEventListener('click', () => {
  const f = fenInput.value.trim();
  if (!f) return;
  try {
    const test = new ChessEngine(null);
    test.setFen(f);
    newGame(f);
  } catch {
    gameBanner.textContent = 'Invalid FEN string';
  }
});

btnCopyPgn.addEventListener('click', () => {
  let pgn = '';
  for (let i = 0; i < moveHistory.length; i += 2) {
    pgn += `${Math.floor(i / 2) + 1}. ${moveHistory[i].san}`;
    if (i + 1 < moveHistory.length) pgn += ` ${moveHistory[i + 1].san}`;
    pgn += ' ';
  }
  const st = uiEngine.getGameStatus();
  pgn += st.over ? st.result : '*';
  navigator.clipboard?.writeText(pgn.trim());
  btnCopyPgn.textContent = 'Copied!';
  setTimeout(() => (btnCopyPgn.textContent = 'Copy PGN'), 1200);
});

// Boot
renderAll();
initWorker();
