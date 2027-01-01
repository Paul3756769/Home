// Zero-dependency neural-network (NNUE) chess engine core
// Shared by Web Worker and Node verification tests.
// NNUE Architecture: (768 -> 128)x2 -> 8 output buckets, SCReLU, QA=255, QB=64, SCALE=400

export const WHITE = 0;
export const BLACK = 1;

export const PAWN = 0;
export const KNIGHT = 1;
export const BISHOP = 2;
export const ROOK = 3;
export const QUEEN = 4;
export const KING = 5;
export const NO_PIECE = -1;

export const INPUT_SIZE = 768;
export const HIDDEN_SIZE = 128;
export const NUM_BUCKETS = 8;
export const QA = 255;
export const QB = 64;
export const EVAL_SCALE = 400;
export const NNUE_MAGIC = 0x45554e4e; // "NNUE"
export const NNUE_VERSION = 1;

export const MAX_PLY = 128;
export const INF_SCORE = 30000;
export const MATE_SCORE = 29000;
export const MATE_BOUND = 28000;

export const STARTPOS_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const PIECE_CHARS = ['P', 'N', 'B', 'R', 'Q', 'K', 'p', 'n', 'b', 'r', 'q', 'k'];
const PROMO_CHARS = ['p', 'n', 'b', 'r', 'q', 'k'];
const MVV_VAL = new Int32Array([100, 320, 330, 500, 900, 10000]);

const CASTLE_MASK = new Int8Array([
  13, 15, 15, 15, 12, 15, 15, 14,
  15, 15, 15, 15, 15, 15, 15, 15,
  15, 15, 15, 15, 15, 15, 15, 15,
  15, 15, 15, 15, 15, 15, 15, 15,
  15, 15, 15, 15, 15, 15, 15, 15,
  15, 15, 15, 15, 15, 15, 15, 15,
  15, 15, 15, 15, 15, 15, 15, 15,
   7, 15, 15, 15,  3, 15, 15, 11
]);

// Move encoding (32-bit int):
// bits 0..5:   from
// bits 6..11:  to
// bits 12..14: promo_pt + 1 (0=none)
// bit  15:     capture
// bit  16:     en passant
// bit  17:     castle
// bits 18..21: moved piece (0..11)
// bits 22..25: captured piece (0..11, or 15 if none)
export function encodeMove(from, to, promoPt, isCap, isEp, isCastle, movedP, capP) {
  return (
    from |
    (to << 6) |
    ((promoPt >= 0 ? promoPt + 1 : 0) << 12) |
    (isCap ? 1 << 15 : 0) |
    (isEp ? 1 << 16 : 0) |
    (isCastle ? 1 << 17 : 0) |
    (movedP << 18) |
    ((capP >= 0 ? capP : 15) << 22)
  );
}
export function moveFrom(m) { return m & 63; }
export function moveTo(m) { return (m >>> 6) & 63; }
export function movePromo(m) { const p = (m >>> 12) & 7; return p ? p - 1 : -1; }
export function moveIsCap(m) { return (m & (1 << 15)) !== 0; }
export function moveIsEp(m) { return (m & (1 << 16)) !== 0; }
export function moveIsCastle(m) { return (m & (1 << 17)) !== 0; }
export function movePiece(m) { return (m >>> 18) & 15; }
export function moveCaptured(m) { const c = (m >>> 22) & 15; return c === 15 ? -1 : c; }

export function sqToAlg(sq) {
  return String.fromCharCode(97 + (sq & 7), 49 + (sq >>> 3));
}
export function algToSq(alg) {
  return (alg.charCodeAt(1) - 49) * 8 + (alg.charCodeAt(0) - 97);
}
export function moveToUci(m) {
  if (!m) return '0000';
  let s = sqToAlg(moveFrom(m)) + sqToAlg(moveTo(m));
  const pr = movePromo(m);
  if (pr >= 0) s += PROMO_CHARS[pr];
  return s;
}

export function evalBucket(pieceCount) {
  let b = ((pieceCount - 2) / 4) | 0;
  if (b < 0) b = 0;
  else if (b >= NUM_BUCKETS) b = NUM_BUCKETS - 1;
  return b;
}

// Precomputed attack tables
const KNIGHT_DIRS = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2],
  [1, -2], [1, 2], [2, -1], [2, 1]
];
const KING_DIRS = [
  [-1, -1], [-1, 0], [-1, 1], [0, -1],
  [0, 1], [1, -1], [1, 0], [1, 1]
];
const BISHOP_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ROOK_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const KNIGHT_TABLE = new Array(64);
const KING_TABLE = new Array(64);
const BISHOP_RAYS = new Array(64); // array of 4 Int8Arrays
const ROOK_RAYS = new Array(64);   // array of 4 Int8Arrays

for (let sq = 0; sq < 64; sq++) {
  const r = sq >>> 3;
  const f = sq & 7;
  const nk = [];
  for (const [dr, df] of KNIGHT_DIRS) {
    const nr = r + dr, nf = f + df;
    if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) nk.push(nr * 8 + nf);
  }
  KNIGHT_TABLE[sq] = Int8Array.from(nk);

  const kg = [];
  for (const [dr, df] of KING_DIRS) {
    const nr = r + dr, nf = f + df;
    if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) kg.push(nr * 8 + nf);
  }
  KING_TABLE[sq] = Int8Array.from(kg);

  BISHOP_RAYS[sq] = BISHOP_DIRS.map(([dr, df]) => {
    const ray = [];
    let nr = r + dr, nf = f + df;
    while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
      ray.push(nr * 8 + nf);
      nr += dr; nf += df;
    }
    return Int8Array.from(ray);
  });

  ROOK_RAYS[sq] = ROOK_DIRS.map(([dr, df]) => {
    const ray = [];
    let nr = r + dr, nf = f + df;
    while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
      ray.push(nr * 8 + nf);
      nr += dr; nf += df;
    }
    return Int8Array.from(ray);
  });
}

// Deterministic 32-bit split Zobrist tables (no BigInt in hot loops!)
function makeRng32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
}
const randLo = makeRng32(0x12345678);
const randHi = makeRng32(0x9e3779b9);

const ZOB_PIECE_LO = new Uint32Array(12 * 64);
const ZOB_PIECE_HI = new Uint32Array(12 * 64);
for (let i = 0; i < 12 * 64; i++) {
  ZOB_PIECE_LO[i] = randLo();
  ZOB_PIECE_HI[i] = randHi();
}
const ZOB_CASTLE_LO = new Uint32Array(16);
const ZOB_CASTLE_HI = new Uint32Array(16);
for (let i = 0; i < 16; i++) {
  ZOB_CASTLE_LO[i] = randLo();
  ZOB_CASTLE_HI[i] = randHi();
}
const ZOB_EP_LO = new Uint32Array(9);
const ZOB_EP_HI = new Uint32Array(9);
for (let i = 0; i < 9; i++) {
  ZOB_EP_LO[i] = randLo();
  ZOB_EP_HI[i] = randHi();
}
const ZOB_SIDE_LO = randLo();
const ZOB_SIDE_HI = randHi();

// Precomputed LMR table
const LMR_TABLE = new Int8Array(64 * 64);
for (let d = 1; d < 64; d++) {
  for (let m = 1; m < 64; m++) {
    let r = Math.floor(0.75 + Math.log(d) * Math.log(m) / 2.25);
    if (r < 0) r = 0;
    LMR_TABLE[d * 64 + m] = r;
  }
}

// ============================================================================
// NNUE Weights Loader
// ============================================================================
export class NNUEWeights {
  constructor(arrayBuffer) {
    const view = new DataView(arrayBuffer);
    const magic = view.getUint32(0, true);
    const version = view.getUint32(4, true);
    const hiddenSize = view.getUint32(8, true);
    const numBuckets = view.getUint32(12, true);
    if (magic !== NNUE_MAGIC) {
      throw new Error(`Invalid NNUE magic: 0x${magic.toString(16)}`);
    }
    if (version !== NNUE_VERSION || hiddenSize !== HIDDEN_SIZE || numBuckets !== NUM_BUCKETS) {
      throw new Error(`Unsupported NNUE header: v${version} h=${hiddenSize} b=${numBuckets}`);
    }
    let off = 16;
    const w1Len = INPUT_SIZE * HIDDEN_SIZE;
    this.W1 = new Int16Array(w1Len);
    for (let i = 0; i < w1Len; i++) {
      this.W1[i] = view.getInt16(off, true);
      off += 2;
    }
    this.b1 = new Int16Array(HIDDEN_SIZE);
    for (let i = 0; i < HIDDEN_SIZE; i++) {
      this.b1[i] = view.getInt16(off, true);
      off += 2;
    }
    const w2Len = NUM_BUCKETS * HIDDEN_SIZE * 2;
    this.W2 = new Int16Array(w2Len);
    for (let i = 0; i < w2Len; i++) {
      this.W2[i] = view.getInt16(off, true);
      off += 2;
    }
    this.b2 = new Int32Array(NUM_BUCKETS);
    for (let i = 0; i < NUM_BUCKETS; i++) {
      this.b2[i] = view.getInt32(off, true);
      off += 4;
    }
    this.hiddenSize = hiddenSize;
    this.numBuckets = numBuckets;
  }
}

// ============================================================================
// Transposition Table (1M entries, ~16 MB flat typed arrays)
// ============================================================================
const TT_BITS = 20;
const TT_SIZE = 1 << TT_BITS;
const TT_MASK = TT_SIZE - 1;
const TT_NONE = 0;
const TT_EXACT = 1;
const TT_LOWER = 2;
const TT_UPPER = 3;

// ============================================================================
// Chess Position + Incremental NNUE + Alpha-Beta Search Engine
// ============================================================================
export class ChessEngine {
  constructor(weights = null) {
    this.weights = weights;
    this.board = new Int8Array(64);
    this.board.fill(NO_PIECE);
    this.kingSq = new Int8Array(2);
    this.side = WHITE;
    this.castling = 0;
    this.epSq = -1;
    this.halfmove = 0;
    this.fullmove = 1;
    this.pieceCount = 0;
    this.hashLo = 0;
    this.hashHi = 0;

    // Incremental NNUE accumulator stack (sized for full games + search)
    this.accW = new Int16Array(1024 * HIDDEN_SIZE);
    this.accB = new Int16Array(1024 * HIDDEN_SIZE);
    this.accPly = 0;

    // Move & score stacks (zero allocations during search)
    this.moveStack = new Int32Array((MAX_PLY + 16) * 256);
    this.scoreStack = new Int32Array((MAX_PLY + 16) * 256);

    // Undo stacks
    const UCAP = 1024;
    this.uCastle = new Int8Array(UCAP);
    this.uEp = new Int8Array(UCAP);
    this.uHalf = new Int16Array(UCAP);
    this.uHashLo = new Uint32Array(UCAP);
    this.uHashHi = new Uint32Array(UCAP);
    this.uPc = new Int8Array(UCAP);
    this.uPly = 0;

    // History hashes for repetition detection (max 1024 plies)
    this.histLo = new Uint32Array(1024);
    this.histHi = new Uint32Array(1024);
    this.histLen = 0;

    // Search tables
    this.ttKeyLo = new Uint32Array(TT_SIZE);
    this.ttKeyHi = new Uint32Array(TT_SIZE);
    this.ttMove = new Int32Array(TT_SIZE);
    this.ttScore = new Int16Array(TT_SIZE);
    this.ttDepth = new Int8Array(TT_SIZE);
    this.ttFlag = new Uint8Array(TT_SIZE);
    this.ttUsed = 0;

    this.killers = new Int32Array(MAX_PLY * 2);
    this.history = new Int32Array(2 * 64 * 64);
    this.counterMove = new Int32Array(64 * 64);

    // PV triangular table
    this.pvTable = new Int32Array(MAX_PLY * MAX_PLY);
    this.pvLen = new Int32Array(MAX_PLY);

    // Search control
    this.nodes = 0;
    this.seldepth = 0;
    this.stopFlag = false;
    this.deadline = 0;
    this.nodeLimit = 0;

    this.setFen(STARTPOS_FEN);
  }

  setWeights(weights) {
    this.weights = weights;
    this.refreshAcc();
  }

  clearTT() {
    this.ttFlag.fill(0);
    this.ttMove.fill(0);
    this.ttKeyLo.fill(0);
    this.ttKeyHi.fill(0);
    this.ttUsed = 0;
  }

  clearHeuristics() {
    this.killers.fill(0);
    this.counterMove.fill(0);
    for (let i = 0; i < this.history.length; i++) {
      this.history[i] = this.history[i] >>> 2;
    }
  }

  setFen(fen) {
    this.board.fill(NO_PIECE);
    this.pieceCount = 0;
    this.castling = 0;
    this.epSq = -1;
    this.halfmove = 0;
    this.fullmove = 1;
    this.hashLo = 0;
    this.hashHi = 0;
    this.uPly = 0;

    const parts = fen.trim().split(/\s+/);
    const placement = parts[0];
    let r = 7, f = 0;
    for (let i = 0; i < placement.length; i++) {
      const c = placement[i];
      if (c === '/') {
        r--; f = 0;
      } else if (c >= '1' && c <= '8') {
        f += c.charCodeAt(0) - 48;
      } else {
        const idx = PIECE_CHARS.indexOf(c);
        if (idx >= 0) {
          const sq = r * 8 + f;
          this.board[sq] = idx;
          this.pieceCount++;
          if (idx === KING) this.kingSq[WHITE] = sq;
          else if (idx === 6 + KING) this.kingSq[BLACK] = sq;
          const zi = idx * 64 + sq;
          this.hashLo = (this.hashLo ^ ZOB_PIECE_LO[zi]) >>> 0;
          this.hashHi = (this.hashHi ^ ZOB_PIECE_HI[zi]) >>> 0;
          f++;
        }
      }
    }

    this.side = parts[1] === 'b' ? BLACK : WHITE;
    if (this.side === BLACK) {
      this.hashLo = (this.hashLo ^ ZOB_SIDE_LO) >>> 0;
      this.hashHi = (this.hashHi ^ ZOB_SIDE_HI) >>> 0;
    }
    const castleStr = parts[2] || '-';
    if (castleStr.includes('K')) this.castling |= 1;
    if (castleStr.includes('Q')) this.castling |= 2;
    if (castleStr.includes('k')) this.castling |= 4;
    if (castleStr.includes('q')) this.castling |= 8;
    this.hashLo = (this.hashLo ^ ZOB_CASTLE_LO[this.castling]) >>> 0;
    this.hashHi = (this.hashHi ^ ZOB_CASTLE_HI[this.castling]) >>> 0;

    const epStr = parts[3] || '-';
    if (epStr !== '-' && epStr.length === 2) {
      this.epSq = algToSq(epStr);
      const ef = this.epSq & 7;
      this.hashLo = (this.hashLo ^ ZOB_EP_LO[ef]) >>> 0;
      this.hashHi = (this.hashHi ^ ZOB_EP_HI[ef]) >>> 0;
    } else {
      this.hashLo = (this.hashLo ^ ZOB_EP_LO[8]) >>> 0;
      this.hashHi = (this.hashHi ^ ZOB_EP_HI[8]) >>> 0;
    }

    this.halfmove = parts[4] ? parseInt(parts[4], 10) || 0 : 0;
    this.fullmove = parts[5] ? parseInt(parts[5], 10) || 1 : 1;

    this.histLo[0] = this.hashLo;
    this.histHi[0] = this.hashHi;
    this.histLen = 1;

    if (this.weights) this.refreshAcc();
  }

  getFen() {
    let s = '';
    for (let r = 7; r >= 0; r--) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.board[r * 8 + f];
        if (p === NO_PIECE) empty++;
        else {
          if (empty) { s += empty; empty = 0; }
          s += PIECE_CHARS[p];
        }
      }
      if (empty) s += empty;
      if (r > 0) s += '/';
    }
    s += this.side === WHITE ? ' w ' : ' b ';
    let cs = '';
    if (this.castling & 1) cs += 'K';
    if (this.castling & 2) cs += 'Q';
    if (this.castling & 4) cs += 'k';
    if (this.castling & 8) cs += 'q';
    s += cs || '-';
    s += ' ' + (this.epSq >= 0 ? sqToAlg(this.epSq) : '-');
    s += ` ${this.halfmove} ${this.fullmove}`;
    return s;
  }

  // NNUE Accumulator operations
  accAdd(ply, color, pt, sq) {
    const W1 = this.weights.W1;
    const fw = (color * 384 + pt * 64 + sq) * HIDDEN_SIZE;
    const fb = ((color ^ 1) * 384 + pt * 64 + (sq ^ 56)) * HIDDEN_SIZE;
    const base = ply * HIDDEN_SIZE;
    const aw = this.accW;
    const ab = this.accB;
    for (let h = 0; h < HIDDEN_SIZE; h++) {
      aw[base + h] += W1[fw + h];
      ab[base + h] += W1[fb + h];
    }
  }

  accSub(ply, color, pt, sq) {
    const W1 = this.weights.W1;
    const fw = (color * 384 + pt * 64 + sq) * HIDDEN_SIZE;
    const fb = ((color ^ 1) * 384 + pt * 64 + (sq ^ 56)) * HIDDEN_SIZE;
    const base = ply * HIDDEN_SIZE;
    const aw = this.accW;
    const ab = this.accB;
    for (let h = 0; h < HIDDEN_SIZE; h++) {
      aw[base + h] -= W1[fw + h];
      ab[base + h] -= W1[fb + h];
    }
  }

  refreshAcc() {
    if (!this.weights) return;
    this.accPly = 0;
    const b1 = this.weights.b1;
    const aw = this.accW;
    const ab = this.accB;
    for (let h = 0; h < HIDDEN_SIZE; h++) {
      aw[h] = b1[h];
      ab[h] = b1[h];
    }
    const board = this.board;
    for (let sq = 0; sq < 64; sq++) {
      const p = board[sq];
      if (p !== NO_PIECE) {
        const c = p >= 6 ? 1 : 0;
        const pt = c ? p - 6 : p;
        this.accAdd(0, c, pt, sq);
      }
    }
  }

  // Exact quantized NNUE evaluation matching C++ train_nnue.cpp
  evaluateNNUE() {
    const net = this.weights;
    const W2 = net.W2;
    const b2 = net.b2;
    const base = this.accPly * HIDDEN_SIZE;
    const stmA = this.side === WHITE ? this.accW : this.accB;
    const nstmA = this.side === WHITE ? this.accB : this.accW;
    const b = evalBucket(this.pieceCount);
    const w2Off = b * 256;

    let sum = 0;
    for (let h = 0; h < HIDDEN_SIZE; h++) {
      let s = stmA[base + h];
      if (s < 0) s = 0;
      else if (s > QA) s = QA;
      let n = nstmA[base + h];
      if (n < 0) n = 0;
      else if (n > QA) n = QA;
      sum += s * s * W2[w2Off + h] + n * n * W2[w2Off + HIDDEN_SIZE + h];
    }
    const scaled = sum / QA + b2[b];
    return Math.round((scaled * EVAL_SCALE) / (QA * QB));
  }

  getStaticEvalDetails() {
    const cp = this.evaluateNNUE();
    const whiteCp = this.side === WHITE ? cp : -cp;
    return {
      cp,
      whiteCp,
      bucket: evalBucket(this.pieceCount),
      pieceCount: this.pieceCount,
      stm: this.side
    };
  }

  isAttacked(sq, byColor) {
    const board = this.board;
    const off = byColor === WHITE ? 0 : 6;
    const r = sq >>> 3;
    const f = sq & 7;

    // Pawns
    const pTarget = off + PAWN;
    const pr = byColor === WHITE ? r - 1 : r + 1;
    if (pr >= 0 && pr < 8) {
      if (f > 0 && board[pr * 8 + f - 1] === pTarget) return true;
      if (f < 7 && board[pr * 8 + f + 1] === pTarget) return true;
    }

    // Knights
    const nTarget = off + KNIGHT;
    const nMoves = KNIGHT_TABLE[sq];
    for (let i = 0; i < nMoves.length; i++) {
      if (board[nMoves[i]] === nTarget) return true;
    }

    // King
    const kTarget = off + KING;
    const kMoves = KING_TABLE[sq];
    for (let i = 0; i < kMoves.length; i++) {
      if (board[kMoves[i]] === kTarget) return true;
    }

    // Bishops / Queens
    const bTarget = off + BISHOP;
    const qTarget = off + QUEEN;
    const bRays = BISHOP_RAYS[sq];
    for (let d = 0; d < 4; d++) {
      const ray = bRays[d];
      for (let i = 0; i < ray.length; i++) {
        const p = board[ray[i]];
        if (p !== NO_PIECE) {
          if (p === bTarget || p === qTarget) return true;
          break;
        }
      }
    }

    // Rooks / Queens
    const rTarget = off + ROOK;
    const rRays = ROOK_RAYS[sq];
    for (let d = 0; d < 4; d++) {
      const ray = rRays[d];
      for (let i = 0; i < ray.length; i++) {
        const p = board[ray[i]];
        if (p !== NO_PIECE) {
          if (p === rTarget || p === qTarget) return true;
          break;
        }
      }
    }

    return false;
  }

  inCheck(color = this.side) {
    return this.isAttacked(this.kingSq[color], color ^ 1);
  }

  hasNonPawnMaterial(color) {
    const off = color === WHITE ? 0 : 6;
    const board = this.board;
    for (let sq = 0; sq < 64; sq++) {
      const p = board[sq];
      if (p > off + PAWN && p < off + KING) return true;
    }
    return false;
  }

  isRepetition() {
    const len = this.histLen;
    const limit = Math.max(0, len - 1 - this.halfmove);
    const hl = this.hashLo;
    const hh = this.hashHi;
    for (let i = len - 3; i >= limit; i -= 2) {
      if (this.histLo[i] === hl && this.histHi[i] === hh) return true;
    }
    return false;
  }

  isThreefoldRepetition() {
    const len = this.histLen;
    const limit = Math.max(0, len - 1 - this.halfmove);
    const hl = this.hashLo;
    const hh = this.hashHi;
    let count = 1;
    for (let i = len - 3; i >= limit; i -= 2) {
      if (this.histLo[i] === hl && this.histHi[i] === hh) {
        count++;
        if (count >= 3) return true;
      }
    }
    return false;
  }

  isInsufficientMaterial() {
    if (this.pieceCount === 2) return true;
    if (this.pieceCount > 4) return false;
    let wB = -1, bB = -1, minors = 0;
    const board = this.board;
    for (let sq = 0; sq < 64; sq++) {
      const p = board[sq];
      if (p === NO_PIECE) continue;
      const pt = p >= 6 ? p - 6 : p;
      if (pt === PAWN || pt === ROOK || pt === QUEEN) return false;
      if (pt === KNIGHT) minors++;
      if (pt === BISHOP) {
        minors++;
        if (p < 6) wB = sq; else bB = sq;
      }
    }
    if (this.pieceCount === 3) return minors === 1;
    if (this.pieceCount === 4 && wB >= 0 && bB >= 0) {
      const wc = ((wB >>> 3) + (wB & 7)) & 1;
      const bc = ((bB >>> 3) + (bB & 7)) & 1;
      return wc === bc;
    }
    return false;
  }

  makeMove(m) {
    const up = this.uPly++;
    this.uCastle[up] = this.castling;
    this.uEp[up] = this.epSq;
    this.uHalf[up] = this.halfmove;
    this.uHashLo[up] = this.hashLo;
    this.uHashHi[up] = this.hashHi;
    this.uPc[up] = this.pieceCount;

    const from = m & 63;
    const to = (m >>> 6) & 63;
    const moved = (m >>> 18) & 15;
    const capRaw = (m >>> 22) & 15;
    const cap = capRaw === 15 ? -1 : capRaw;
    const promoRaw = (m >>> 12) & 7;
    const promo = promoRaw ? promoRaw - 1 : -1;
    const isEp = (m & (1 << 16)) !== 0;
    const isCastle = (m & (1 << 17)) !== 0;
    const isCap = (m & (1 << 15)) !== 0;
    const c = this.side;
    const pt = c ? moved - 6 : moved;

    const hasNet = this.weights !== null;
    if (hasNet) {
      const oldOff = this.accPly * HIDDEN_SIZE;
      this.accPly++;
      const newOff = this.accPly * HIDDEN_SIZE;
      this.accW.copyWithin(newOff, oldOff, oldOff + HIDDEN_SIZE);
      this.accB.copyWithin(newOff, oldOff, oldOff + HIDDEN_SIZE);
    }

    let hl = this.hashLo;
    let hh = this.hashHi;

    const oldEpIdx = this.epSq >= 0 ? (this.epSq & 7) : 8;
    hl ^= ZOB_EP_LO[oldEpIdx]; hh ^= ZOB_EP_HI[oldEpIdx];
    hl ^= ZOB_CASTLE_LO[this.castling]; hh ^= ZOB_CASTLE_HI[this.castling];
    this.epSq = -1;

    this.halfmove = (pt === PAWN || isCap) ? 0 : this.halfmove + 1;

    // Remove moving piece
    this.board[from] = NO_PIECE;
    const zFrom = moved * 64 + from;
    hl ^= ZOB_PIECE_LO[zFrom]; hh ^= ZOB_PIECE_HI[zFrom];
    if (hasNet) this.accSub(this.accPly, c, pt, from);

    // Handle capture
    if (isEp) {
      const capSq = c === WHITE ? to - 8 : to + 8;
      const epPawn = (c ^ 1) * 6 + PAWN;
      this.board[capSq] = NO_PIECE;
      this.pieceCount--;
      const zCap = epPawn * 64 + capSq;
      hl ^= ZOB_PIECE_LO[zCap]; hh ^= ZOB_PIECE_HI[zCap];
      if (hasNet) this.accSub(this.accPly, c ^ 1, PAWN, capSq);
    } else if (cap >= 0) {
      this.pieceCount--;
      const zCap = cap * 64 + to;
      hl ^= ZOB_PIECE_LO[zCap]; hh ^= ZOB_PIECE_HI[zCap];
      if (hasNet) this.accSub(this.accPly, c ^ 1, cap >= 6 ? cap - 6 : cap, to);
    }

    // Place piece (or promoted)
    const placedPt = promo >= 0 ? promo : pt;
    const placed = c * 6 + placedPt;
    this.board[to] = placed;
    const zTo = placed * 64 + to;
    hl ^= ZOB_PIECE_LO[zTo]; hh ^= ZOB_PIECE_HI[zTo];
    if (pt === KING) this.kingSq[c] = to;
    if (hasNet) this.accAdd(this.accPly, c, placedPt, to);

    // Castling rook
    if (isCastle) {
      let rFrom, rTo;
      if (to === 6) { rFrom = 7; rTo = 5; }
      else if (to === 2) { rFrom = 0; rTo = 3; }
      else if (to === 62) { rFrom = 63; rTo = 61; }
      else { rFrom = 56; rTo = 59; }
      const rook = c * 6 + ROOK;
      this.board[rFrom] = NO_PIECE;
      this.board[rTo] = rook;
      hl ^= ZOB_PIECE_LO[rook * 64 + rFrom] ^ ZOB_PIECE_LO[rook * 64 + rTo];
      hh ^= ZOB_PIECE_HI[rook * 64 + rFrom] ^ ZOB_PIECE_HI[rook * 64 + rTo];
      if (hasNet) {
        this.accSub(this.accPly, c, ROOK, rFrom);
        this.accAdd(this.accPly, c, ROOK, rTo);
      }
    }

    if (pt === PAWN && Math.abs(to - from) === 16) {
      this.epSq = (from + to) >>> 1;
    }

    this.castling &= CASTLE_MASK[from] & CASTLE_MASK[to];
    hl ^= ZOB_CASTLE_LO[this.castling]; hh ^= ZOB_CASTLE_HI[this.castling];
    const newEpIdx = this.epSq >= 0 ? (this.epSq & 7) : 8;
    hl ^= ZOB_EP_LO[newEpIdx]; hh ^= ZOB_EP_HI[newEpIdx];

    if (c === BLACK) this.fullmove++;
    this.side = c ^ 1;
    hl = (hl ^ ZOB_SIDE_LO) >>> 0;
    hh = (hh ^ ZOB_SIDE_HI) >>> 0;

    this.hashLo = hl;
    this.hashHi = hh;
    this.histLo[this.histLen] = hl;
    this.histHi[this.histLen] = hh;
    this.histLen++;
  }

  unmakeMove(m) {
    this.histLen--;
    this.side ^= 1;
    const c = this.side;
    if (c === BLACK) this.fullmove--;

    const from = m & 63;
    const to = (m >>> 6) & 63;
    const moved = (m >>> 18) & 15;
    const capRaw = (m >>> 22) & 15;
    const cap = capRaw === 15 ? -1 : capRaw;
    const isEp = (m & (1 << 16)) !== 0;
    const isCastle = (m & (1 << 17)) !== 0;

    this.board[from] = moved;
    this.board[to] = isEp ? NO_PIECE : (cap >= 0 ? cap : NO_PIECE);
    if (moved === KING || moved === 6 + KING) this.kingSq[c] = from;

    if (isEp) {
      const capSq = c === WHITE ? to - 8 : to + 8;
      this.board[capSq] = (c ^ 1) * 6 + PAWN;
    }
    if (isCastle) {
      let rFrom, rTo;
      if (to === 6) { rFrom = 7; rTo = 5; }
      else if (to === 2) { rFrom = 0; rTo = 3; }
      else if (to === 62) { rFrom = 63; rTo = 61; }
      else { rFrom = 56; rTo = 59; }
      this.board[rTo] = NO_PIECE;
      this.board[rFrom] = c * 6 + ROOK;
    }

    const up = --this.uPly;
    this.castling = this.uCastle[up];
    this.epSq = this.uEp[up];
    this.halfmove = this.uHalf[up];
    this.hashLo = this.uHashLo[up];
    this.hashHi = this.uHashHi[up];
    this.pieceCount = this.uPc[up];
    if (this.weights !== null) this.accPly--;
  }

  makeNull() {
    const up = this.uPly++;
    this.uEp[up] = this.epSq;
    this.uHalf[up] = this.halfmove;
    this.uHashLo[up] = this.hashLo;
    this.uHashHi[up] = this.hashHi;

    let hl = this.hashLo;
    let hh = this.hashHi;
    const oldEpIdx = this.epSq >= 0 ? (this.epSq & 7) : 8;
    hl ^= ZOB_EP_LO[oldEpIdx] ^ ZOB_EP_LO[8] ^ ZOB_SIDE_LO;
    hh ^= ZOB_EP_HI[oldEpIdx] ^ ZOB_EP_HI[8] ^ ZOB_SIDE_HI;
    this.epSq = -1;
    this.halfmove++;
    this.side ^= 1;
    this.hashLo = hl >>> 0;
    this.hashHi = hh >>> 0;
    this.histLo[this.histLen] = this.hashLo;
    this.histHi[this.histLen] = this.hashHi;
    this.histLen++;
  }

  unmakeNull() {
    this.histLen--;
    this.side ^= 1;
    const up = --this.uPly;
    this.epSq = this.uEp[up];
    this.halfmove = this.uHalf[up];
    this.hashLo = this.uHashLo[up];
    this.hashHi = this.uHashHi[up];
  }

  generatePseudo(out, base, capsOnly) {
    let count = base;
    const board = this.board;
    const us = this.side;
    const them = us ^ 1;
    const usOff = us * 6;
    const themMin = them * 6;
    const themMax = themMin + 5;
    const dir = us === WHITE ? 8 : -8;
    const startRank = us === WHITE ? 1 : 6;
    const promoRank = us === WHITE ? 7 : 0;

    for (let sq = 0; sq < 64; sq++) {
      const p = board[sq];
      if (p < usOff || p > usOff + 5) continue;
      const pt = p - usOff;

      if (pt === PAWN) {
        const r = sq >>> 3;
        const f = sq & 7;
        const fwd = sq + dir;
        if (board[fwd] === NO_PIECE) {
          const fr = fwd >>> 3;
          if (fr === promoRank) {
            out[count++] = encodeMove(sq, fwd, QUEEN, false, false, false, p, -1);
            if (!capsOnly) {
              out[count++] = encodeMove(sq, fwd, ROOK, false, false, false, p, -1);
              out[count++] = encodeMove(sq, fwd, BISHOP, false, false, false, p, -1);
              out[count++] = encodeMove(sq, fwd, KNIGHT, false, false, false, p, -1);
            }
          } else if (!capsOnly) {
            out[count++] = encodeMove(sq, fwd, -1, false, false, false, p, -1);
            if (r === startRank) {
              const fwd2 = fwd + dir;
              if (board[fwd2] === NO_PIECE) {
                out[count++] = encodeMove(sq, fwd2, -1, false, false, false, p, -1);
              }
            }
          }
        }
        // Captures
        if (f > 0) {
          const to = fwd - 1;
          const cp = board[to];
          if (cp >= themMin && cp <= themMax) {
            if ((to >>> 3) === promoRank) {
              out[count++] = encodeMove(sq, to, QUEEN, true, false, false, p, cp);
              out[count++] = encodeMove(sq, to, ROOK, true, false, false, p, cp);
              out[count++] = encodeMove(sq, to, BISHOP, true, false, false, p, cp);
              out[count++] = encodeMove(sq, to, KNIGHT, true, false, false, p, cp);
            } else {
              out[count++] = encodeMove(sq, to, -1, true, false, false, p, cp);
            }
          } else if (to === this.epSq) {
            out[count++] = encodeMove(sq, to, -1, true, true, false, p, themMin + PAWN);
          }
        }
        if (f < 7) {
          const to = fwd + 1;
          const cp = board[to];
          if (cp >= themMin && cp <= themMax) {
            if ((to >>> 3) === promoRank) {
              out[count++] = encodeMove(sq, to, QUEEN, true, false, false, p, cp);
              out[count++] = encodeMove(sq, to, ROOK, true, false, false, p, cp);
              out[count++] = encodeMove(sq, to, BISHOP, true, false, false, p, cp);
              out[count++] = encodeMove(sq, to, KNIGHT, true, false, false, p, cp);
            } else {
              out[count++] = encodeMove(sq, to, -1, true, false, false, p, cp);
            }
          } else if (to === this.epSq) {
            out[count++] = encodeMove(sq, to, -1, true, true, false, p, themMin + PAWN);
          }
        }
      } else if (pt === KNIGHT) {
        const moves = KNIGHT_TABLE[sq];
        for (let i = 0; i < moves.length; i++) {
          const to = moves[i];
          const cp = board[to];
          if (cp === NO_PIECE) {
            if (!capsOnly) out[count++] = encodeMove(sq, to, -1, false, false, false, p, -1);
          } else if (cp >= themMin && cp <= themMax) {
            out[count++] = encodeMove(sq, to, -1, true, false, false, p, cp);
          }
        }
      } else if (pt === KING) {
        const moves = KING_TABLE[sq];
        for (let i = 0; i < moves.length; i++) {
          const to = moves[i];
          const cp = board[to];
          if (cp === NO_PIECE) {
            if (!capsOnly) out[count++] = encodeMove(sq, to, -1, false, false, false, p, -1);
          } else if (cp >= themMin && cp <= themMax) {
            out[count++] = encodeMove(sq, to, -1, true, false, false, p, cp);
          }
        }
      } else {
        if (pt === BISHOP || pt === QUEEN) {
          const rays = BISHOP_RAYS[sq];
          for (let d = 0; d < 4; d++) {
            const ray = rays[d];
            for (let i = 0; i < ray.length; i++) {
              const to = ray[i];
              const cp = board[to];
              if (cp === NO_PIECE) {
                if (!capsOnly) out[count++] = encodeMove(sq, to, -1, false, false, false, p, -1);
              } else {
                if (cp >= themMin && cp <= themMax) {
                  out[count++] = encodeMove(sq, to, -1, true, false, false, p, cp);
                }
                break;
              }
            }
          }
        }
        if (pt === ROOK || pt === QUEEN) {
          const rays = ROOK_RAYS[sq];
          for (let d = 0; d < 4; d++) {
            const ray = rays[d];
            for (let i = 0; i < ray.length; i++) {
              const to = ray[i];
              const cp = board[to];
              if (cp === NO_PIECE) {
                if (!capsOnly) out[count++] = encodeMove(sq, to, -1, false, false, false, p, -1);
              } else {
                if (cp >= themMin && cp <= themMax) {
                  out[count++] = encodeMove(sq, to, -1, true, false, false, p, cp);
                }
                break;
              }
            }
          }
        }
      }
    }

    // Castling
    if (!capsOnly) {
      if (us === WHITE) {
        if ((this.castling & 1) && board[5] === NO_PIECE && board[6] === NO_PIECE) {
          if (!this.isAttacked(4, BLACK) && !this.isAttacked(5, BLACK) && !this.isAttacked(6, BLACK)) {
            out[count++] = encodeMove(4, 6, -1, false, false, true, KING, -1);
          }
        }
        if ((this.castling & 2) && board[1] === NO_PIECE && board[2] === NO_PIECE && board[3] === NO_PIECE) {
          if (!this.isAttacked(4, BLACK) && !this.isAttacked(3, BLACK) && !this.isAttacked(2, BLACK)) {
            out[count++] = encodeMove(4, 2, -1, false, false, true, KING, -1);
          }
        }
      } else {
        if ((this.castling & 4) && board[61] === NO_PIECE && board[62] === NO_PIECE) {
          if (!this.isAttacked(60, WHITE) && !this.isAttacked(61, WHITE) && !this.isAttacked(62, WHITE)) {
            out[count++] = encodeMove(60, 62, -1, false, false, true, 6 + KING, -1);
          }
        }
        if ((this.castling & 8) && board[57] === NO_PIECE && board[58] === NO_PIECE && board[59] === NO_PIECE) {
          if (!this.isAttacked(60, WHITE) && !this.isAttacked(59, WHITE) && !this.isAttacked(58, WHITE)) {
            out[count++] = encodeMove(60, 58, -1, false, false, true, 6 + KING, -1);
          }
        }
      }
    }

    return count - base;
  }

  generateLegalMoves() {
    const pseudo = new Int32Array(256);
    const n = this.generatePseudo(pseudo, 0, false);
    const legal = [];
    const us = this.side;
    for (let i = 0; i < n; i++) {
      const m = pseudo[i];
      this.makeMove(m);
      if (!this.inCheck(us)) legal.push(m);
      this.unmakeMove(m);
    }
    return legal;
  }

  moveToSan(m) {
    const legal = this.generateLegalMoves();
    const from = moveFrom(m);
    const to = moveTo(m);
    const p = movePiece(m);
    const pt = p >= 6 ? p - 6 : p;
    const promo = movePromo(m);
    const isCap = moveIsCap(m);
    const isCastle = moveIsCastle(m);

    if (isCastle) {
      let san = (to & 7) === 6 ? 'O-O' : 'O-O-O';
      this.makeMove(m);
      if (this.inCheck(this.side)) {
        san += this.generateLegalMoves().length === 0 ? '#' : '+';
      }
      this.unmakeMove(m);
      return san;
    }

    const ptLetters = ['', 'N', 'B', 'R', 'Q', 'K'];
    let san = ptLetters[pt];

    if (pt === PAWN) {
      if (isCap) san += String.fromCharCode(97 + (from & 7));
    } else {
      let same = false, sameFile = false, sameRank = false;
      for (const om of legal) {
        if (om === m) continue;
        if (moveTo(om) === to && movePiece(om) === p) {
          same = true;
          if ((moveFrom(om) & 7) === (from & 7)) sameFile = true;
          if ((moveFrom(om) >>> 3) === (from >>> 3)) sameRank = true;
        }
      }
      if (same) {
        if (!sameFile) san += String.fromCharCode(97 + (from & 7));
        else if (!sameRank) san += String.fromCharCode(49 + (from >>> 3));
        else san += sqToAlg(from);
      }
    }

    if (isCap) san += 'x';
    san += sqToAlg(to);
    if (promo >= 0) san += '=' + ptLetters[promo];

    this.makeMove(m);
    if (this.inCheck(this.side)) {
      san += this.generateLegalMoves().length === 0 ? '#' : '+';
    }
    this.unmakeMove(m);
    return san;
  }

  getGameStatus() {
    const legal = this.generateLegalMoves();
    if (legal.length === 0) {
      if (this.inCheck(this.side)) {
        return { over: true, result: this.side === WHITE ? '0-1' : '1-0', reason: 'checkmate' };
      }
      return { over: true, result: '1/2-1/2', reason: 'stalemate' };
    }
    if (this.halfmove >= 100) return { over: true, result: '1/2-1/2', reason: '50-move rule' };
    if (this.isThreefoldRepetition()) return { over: true, result: '1/2-1/2', reason: 'threefold repetition' };
    if (this.isInsufficientMaterial()) return { over: true, result: '1/2-1/2', reason: 'insufficient material' };
    return { over: false, result: '*', reason: '' };
  }

  // Perft (for verification)
  perft(depth) {
    if (depth === 0) return 1;
    const base = depth * 256;
    const n = this.generatePseudo(this.moveStack, base, false);
    const us = this.side;
    let nodes = 0;
    if (depth === 1) {
      for (let i = 0; i < n; i++) {
        const m = this.moveStack[base + i];
        this.makeMove(m);
        if (!this.inCheck(us)) nodes++;
        this.unmakeMove(m);
      }
      return nodes;
    }
    for (let i = 0; i < n; i++) {
      const m = this.moveStack[base + i];
      this.makeMove(m);
      if (!this.inCheck(us)) nodes += this.perft(depth - 1);
      this.unmakeMove(m);
    }
    return nodes;
  }

  // ==========================================================================
  // Search Engine (Iterative Deepening, Aspiration, PVS, TT, NMP, RFP, LMR,
  // Futility, Check Extension, Quiescence w/ Delta Pruning, Killers, Counter, History)
  // ==========================================================================
  checkStop() {
    if (this.stopFlag) return true;
    if (this.nodeLimit > 0 && this.nodes >= this.nodeLimit) {
      this.stopFlag = true;
      return true;
    }
    if (this.deadline > 0 && (this.nodes & 2047) === 0 && performance.now() >= this.deadline) {
      this.stopFlag = true;
      return true;
    }
    return false;
  }

  scoreMove(m, ttMove, ply, prevMove) {
    if (m === ttMove) return 10000000;
    const promoRaw = (m >>> 12) & 7;
    const isCap = (m & (1 << 15)) !== 0;
    if (isCap) {
      const isEp = (m & (1 << 16)) !== 0;
      const cap = (m >>> 22) & 15;
      const victimPt = isEp ? PAWN : (cap >= 6 ? cap - 6 : cap);
      const moved = (m >>> 18) & 15;
      const attackerPt = moved >= 6 ? moved - 6 : moved;
      let sc = 1000000 + MVV_VAL[victimPt] * 16 - attackerPt;
      if (promoRaw) sc += MVV_VAL[promoRaw - 1] * 10;
      return sc;
    }
    if (promoRaw) return 900000 + MVV_VAL[promoRaw - 1] * 16;
    if (ply < MAX_PLY) {
      const kOff = ply * 2;
      if (m === this.killers[kOff]) return 800000;
      if (m === this.killers[kOff + 1]) return 700000;
    }
    if (prevMove) {
      const cm = this.counterMove[(prevMove & 63) * 64 + ((prevMove >>> 6) & 63)];
      if (m === cm) return 600000;
    }
    const hOff = this.side * 4096 + (m & 63) * 64 + ((m >>> 6) & 63);
    return this.history[hOff];
  }

  qsearch(alpha, beta, ply) {
    if (ply < MAX_PLY) this.pvLen[ply] = ply;
    if (this.checkStop()) return 0;
    this.nodes++;
    if (ply > this.seldepth) this.seldepth = ply;
    if (ply >= MAX_PLY - 1) return this.evaluateNNUE();
    if (this.isInsufficientMaterial()) return 0;

    const standPat = this.evaluateNNUE();
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;

    const base = ply * 256;
    const n = this.generatePseudo(this.moveStack, base, true);
    const ms = this.moveStack;
    const ss = this.scoreStack;
    for (let i = 0; i < n; i++) {
      ss[base + i] = this.scoreMove(ms[base + i], 0, ply, 0);
    }

    const us = this.side;
    for (let i = 0; i < n; i++) {
      let bestI = i;
      let bestS = ss[base + i];
      for (let j = i + 1; j < n; j++) {
        if (ss[base + j] > bestS) { bestS = ss[base + j]; bestI = j; }
      }
      const m = ms[base + bestI];
      ms[base + bestI] = ms[base + i];
      ss[base + bestI] = ss[base + i];
      ms[base + i] = m;

      // Delta pruning
      if (((m >>> 12) & 7) === 0 && (m & (1 << 16)) === 0) {
        const cap = (m >>> 22) & 15;
        if (cap !== 15) {
          const capPt = cap >= 6 ? cap - 6 : cap;
          if (standPat + MVV_VAL[capPt] + 220 < alpha) continue;
        }
      }

      this.makeMove(m);
      if (this.inCheck(us)) {
        this.unmakeMove(m);
        continue;
      }
      const sc = -this.qsearch(-beta, -alpha, ply + 1);
      this.unmakeMove(m);
      if (this.stopFlag) return 0;
      if (sc >= beta) return beta;
      if (sc > alpha) alpha = sc;
    }
    return alpha;
  }

  alphabeta(depth, alpha, beta, ply, allowNull, prevMove) {
    this.pvLen[ply] = ply;
    if (ply > 0 && (this.halfmove >= 100 || this.isRepetition() || this.isInsufficientMaterial())) {
      return 0;
    }
    const inChk = this.inCheck(this.side);
    if (inChk && ply < MAX_PLY - 4) depth++;
    if (depth <= 0) return this.qsearch(alpha, beta, ply);

    if (this.checkStop()) return 0;
    this.nodes++;
    if (ply > this.seldepth) this.seldepth = ply;
    if (ply >= MAX_PLY - 1) return this.evaluateNNUE();

    const pvNode = beta - alpha > 1;
    const origAlpha = alpha;
    const hl = this.hashLo;
    const hh = this.hashHi;
    const ttIdx = hl & TT_MASK;
    let ttMove = 0;

    if (this.ttFlag[ttIdx] !== TT_NONE && this.ttKeyLo[ttIdx] === hl && this.ttKeyHi[ttIdx] === hh) {
      ttMove = this.ttMove[ttIdx];
      if (!pvNode && this.ttDepth[ttIdx] >= depth) {
        let tsc = this.ttScore[ttIdx];
        if (tsc > MATE_BOUND) tsc -= ply;
        else if (tsc < -MATE_BOUND) tsc += ply;
        const fl = this.ttFlag[ttIdx];
        if (fl === TT_EXACT) return tsc;
        if (fl === TT_LOWER && tsc >= beta) return tsc;
        if (fl === TT_UPPER && tsc <= alpha) return tsc;
      }
    }

    const staticEval = inChk ? -INF_SCORE : this.evaluateNNUE();

    // Reverse Futility Pruning
    if (!pvNode && !inChk && depth <= 5 && Math.abs(beta) < MATE_BOUND) {
      if (staticEval - 80 * depth >= beta) return staticEval;
    }

    // Null Move Pruning
    if (allowNull && !pvNode && !inChk && depth >= 3 && staticEval >= beta && this.hasNonPawnMaterial(this.side)) {
      const R = 2 + (depth >> 2);
      this.makeNull();
      const sc = -this.alphabeta(depth - 1 - R, -beta, -beta + 1, ply + 1, false, 0);
      this.unmakeNull();
      if (this.stopFlag) return 0;
      if (sc >= beta) return sc > MATE_BOUND ? beta : sc;
    }

    const base = ply * 256;
    const n = this.generatePseudo(this.moveStack, base, false);
    const ms = this.moveStack;
    const ss = this.scoreStack;
    for (let i = 0; i < n; i++) {
      ss[base + i] = this.scoreMove(ms[base + i], ttMove, ply, prevMove);
    }

    const us = this.side;
    let bestMove = 0;
    let bestScore = -INF_SCORE;
    let legalMoves = 0;
    const canFutility = !pvNode && !inChk && depth <= 2 && Math.abs(alpha) < MATE_BOUND;
    const futilityMargin = depth === 1 ? 180 : 340;

    for (let i = 0; i < n; i++) {
      let bestI = i;
      let bestS = ss[base + i];
      for (let j = i + 1; j < n; j++) {
        if (ss[base + j] > bestS) { bestS = ss[base + j]; bestI = j; }
      }
      const m = ms[base + bestI];
      ms[base + bestI] = ms[base + i];
      ss[base + bestI] = ss[base + i];
      ms[base + i] = m;

      const isTactical = (m & (1 << 15)) !== 0 || ((m >>> 12) & 7) !== 0;

      this.makeMove(m);
      if (this.inCheck(us)) {
        this.unmakeMove(m);
        continue;
      }
      legalMoves++;
      const givesCheck = this.inCheck(this.side);

      // Futility pruning for quiet moves at low depth
      if (canFutility && legalMoves > 1 && !isTactical && !givesCheck && staticEval + futilityMargin <= alpha) {
        this.unmakeMove(m);
        continue;
      }

      let sc;
      if (legalMoves === 1) {
        sc = -this.alphabeta(depth - 1, -beta, -alpha, ply + 1, true, m);
      } else {
        let R = 0;
        if (depth >= 3 && legalMoves >= 4 && !inChk && !givesCheck && !isTactical) {
          R = LMR_TABLE[Math.min(depth, 63) * 64 + Math.min(legalMoves, 63)];
          if (pvNode && R > 0) R--;
          if (R >= depth - 1) R = depth - 2;
          if (R < 0) R = 0;
        }
        sc = -this.alphabeta(depth - 1 - R, -alpha - 1, -alpha, ply + 1, true, m);
        if (sc > alpha && R > 0) {
          sc = -this.alphabeta(depth - 1, -alpha - 1, -alpha, ply + 1, true, m);
        }
        if (sc > alpha && sc < beta) {
          sc = -this.alphabeta(depth - 1, -beta, -alpha, ply + 1, true, m);
        }
      }
      this.unmakeMove(m);
      if (this.stopFlag) return 0;

      if (sc > bestScore) {
        bestScore = sc;
        bestMove = m;
        if (sc > alpha) {
          alpha = sc;
          // Update PV
          const pBase = ply * MAX_PLY;
          const cBase = (ply + 1) * MAX_PLY;
          this.pvTable[pBase + ply] = m;
          const cLen = this.pvLen[ply + 1];
          for (let k = ply + 1; k < cLen; k++) {
            this.pvTable[pBase + k] = this.pvTable[cBase + k];
          }
          this.pvLen[ply] = cLen;

          if (alpha >= beta) {
            if (!isTactical && ply < MAX_PLY) {
              const kOff = ply * 2;
              if (this.killers[kOff] !== m) {
                this.killers[kOff + 1] = this.killers[kOff];
                this.killers[kOff] = m;
              }
              if (prevMove) {
                this.counterMove[(prevMove & 63) * 64 + ((prevMove >>> 6) & 63)] = m;
              }
              const hOff = us * 4096 + (m & 63) * 64 + ((m >>> 6) & 63);
              let hVal = this.history[hOff] + depth * depth;
              if (hVal > 500000) hVal = 500000;
              this.history[hOff] = hVal;
            }
            break;
          }
        }
      }
    }

    if (legalMoves === 0) {
      return inChk ? -MATE_SCORE + ply : 0;
    }

    let flag = TT_EXACT;
    if (bestScore <= origAlpha) flag = TT_UPPER;
    else if (bestScore >= beta) flag = TT_LOWER;

    if (this.ttFlag[ttIdx] === TT_NONE || depth >= this.ttDepth[ttIdx] || flag === TT_EXACT) {
      if (this.ttFlag[ttIdx] === TT_NONE) this.ttUsed++;
      this.ttKeyLo[ttIdx] = hl;
      this.ttKeyHi[ttIdx] = hh;
      this.ttMove[ttIdx] = bestMove;
      let tScore = bestScore;
      if (tScore > MATE_BOUND) tScore += ply;
      else if (tScore < -MATE_BOUND) tScore -= ply;
      this.ttScore[ttIdx] = tScore;
      this.ttDepth[ttIdx] = depth;
      this.ttFlag[ttIdx] = flag;
    }

    return bestScore;
  }

  getPvUci() {
    const pv = [];
    const len = this.pvLen[0];
    for (let i = 0; i < len; i++) {
      const m = this.pvTable[i];
      if (!m) break;
      pv.push(m);
    }
    return pv;
  }

  pvToSan(pvMoves) {
    const sanList = [];
    const applied = [];
    for (const m of pvMoves) {
      const legal = this.generateLegalMoves();
      if (!legal.includes(m)) break;
      sanList.push(this.moveToSan(m));
      this.makeMove(m);
      applied.push(m);
    }
    for (let i = applied.length - 1; i >= 0; i--) {
      this.unmakeMove(applied[i]);
    }
    return sanList;
  }

  search({ timeMs = 1500, maxDepth = 40, maxNodes = 0, onInfo = null } = {}) {
    if (!this.weights) {
      throw new Error('NNUE weights not loaded');
    }
    const legal = this.generateLegalMoves();
    if (legal.length === 0) {
      return {
        bestMove: 0,
        uci: '0000',
        san: '',
        score: this.inCheck(this.side) ? -MATE_SCORE : 0,
        mate: null,
        depth: 0,
        seldepth: 0,
        nodes: 0,
        nps: 0,
        timeMs: 0,
        pv: [],
        pvUci: [],
        hashfull: Math.round((this.ttUsed * 1000) / TT_SIZE),
        bucket: evalBucket(this.pieceCount)
      };
    }

    this.nodes = 0;
    this.seldepth = 0;
    this.stopFlag = false;
    this.nodeLimit = maxNodes;
    const t0 = performance.now();
    this.deadline = timeMs > 0 ? t0 + timeMs : 0;
    this.clearHeuristics();

    let bestMove = legal[0];
    let bestScore = 0;
    let bestDepth = 0;
    let bestPv = [legal[0]];

    if (legal.length === 1 && timeMs > 0) {
      // Single legal move — return promptly with NNUE static eval
      this.makeMove(legal[0]);
      bestScore = -this.evaluateNNUE();
      this.unmakeMove(legal[0]);
      bestDepth = 1;
      const elapsed = Math.max(1, performance.now() - t0);
      return {
        bestMove,
        uci: moveToUci(bestMove),
        san: this.moveToSan(bestMove),
        score: bestScore,
        mate: null,
        depth: 1,
        seldepth: 1,
        nodes: 1,
        nps: 1000,
        timeMs: Math.round(elapsed),
        pv: [this.moveToSan(bestMove)],
        pvUci: [moveToUci(bestMove)],
        hashfull: Math.round((this.ttUsed * 1000) / TT_SIZE),
        bucket: evalBucket(this.pieceCount)
      };
    }

    for (let d = 1; d <= maxDepth; d++) {
      let alpha = -INF_SCORE;
      let beta = INF_SCORE;
      let delta = 40;
      let score = 0;

      if (d >= 5 && Math.abs(bestScore) < MATE_BOUND) {
        alpha = Math.max(-INF_SCORE, bestScore - delta);
        beta = Math.min(INF_SCORE, bestScore + delta);
      }

      while (true) {
        score = this.alphabeta(d, alpha, beta, 0, true, 0);
        if (this.stopFlag) break;
        if (score <= alpha && alpha > -INF_SCORE) {
          delta *= 2;
          alpha = delta > 2000 ? -INF_SCORE : Math.max(-INF_SCORE, score - delta);
        } else if (score >= beta && beta < INF_SCORE) {
          delta *= 2;
          beta = delta > 2000 ? INF_SCORE : Math.min(INF_SCORE, score + delta);
        } else {
          break;
        }
      }

      if (this.stopFlag) break;

      const pv = this.getPvUci();
      if (pv.length > 0) {
        bestMove = pv[0];
        bestPv = pv;
      }
      bestScore = score;
      bestDepth = d;

      const elapsed = Math.max(1, performance.now() - t0);
      const mate = Math.abs(bestScore) > MATE_BOUND
        ? (bestScore > 0 ? Math.ceil((MATE_SCORE - bestScore) / 2) : -Math.ceil((MATE_SCORE + bestScore) / 2))
        : null;

      if (onInfo) {
        onInfo({
          depth: d,
          seldepth: this.seldepth,
          score: bestScore,
          mate,
          nodes: this.nodes,
          nps: Math.round((this.nodes * 1000) / elapsed),
          timeMs: Math.round(elapsed),
          pv: this.pvToSan(bestPv),
          pvUci: bestPv.map(moveToUci),
          hashfull: Math.round((this.ttUsed * 1000) / TT_SIZE),
          bucket: evalBucket(this.pieceCount)
        });
      }

      if (mate !== null && Math.abs(mate) * 2 <= d) break;
      if (this.deadline > 0 && performance.now() >= t0 + timeMs * 0.65 && d >= 4) {
        // Soft time limit: don't start an iteration unlikely to finish
        break;
      }
    }

    const elapsed = Math.max(1, performance.now() - t0);
    const mate = Math.abs(bestScore) > MATE_BOUND
      ? (bestScore > 0 ? Math.ceil((MATE_SCORE - bestScore) / 2) : -Math.ceil((MATE_SCORE + bestScore) / 2))
      : null;

    return {
      bestMove,
      uci: moveToUci(bestMove),
      san: this.moveToSan(bestMove),
      score: bestScore,
      mate,
      depth: bestDepth,
      seldepth: this.seldepth,
      nodes: this.nodes,
      nps: Math.round((this.nodes * 1000) / elapsed),
      timeMs: Math.round(elapsed),
      pv: this.pvToSan(bestPv),
      pvUci: bestPv.map(moveToUci),
      hashfull: Math.round((this.ttUsed * 1000) / TT_SIZE),
      bucket: evalBucket(this.pieceCount)
    };
  }
}
