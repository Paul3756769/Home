import { ChessEngine, NNUEWeights, STARTPOS_FEN, moveFrom, moveTo, movePromo } from './chess-core.js';

let engine = null;
let weightsInfo = null;
let searching = false;

self.onmessage = async (e) => {
  const msg = e.data || {};
  try {
    if (msg.type === 'init') {
      const url = msg.weightsUrl || './weights.nnue';
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`Failed to load neural weights: HTTP ${resp.status}`);
      const buf = await resp.arrayBuffer();
      const weights = new NNUEWeights(buf);
      engine = new ChessEngine(weights);
      weightsInfo = {
        bytes: buf.byteLength,
        hiddenSize: weights.hiddenSize,
        numBuckets: weights.numBuckets
      };
      self.postMessage({ type: 'ready', weights: weightsInfo });
      return;
    }

    if (!engine) {
      self.postMessage({ type: 'error', message: 'Engine not initialized' });
      return;
    }

    if (msg.type === 'stop') {
      engine.stopFlag = true;
      return;
    }

    if (msg.type === 'newgame') {
      engine.stopFlag = true;
      engine.clearTT();
      engine.setFen(msg.fen || STARTPOS_FEN);
      self.postMessage({ type: 'eval', ...engine.getStaticEvalDetails() });
      return;
    }

    if (msg.type === 'eval') {
      engine.setFen(msg.fen || STARTPOS_FEN);
      self.postMessage({ type: 'eval', ...engine.getStaticEvalDetails() });
      return;
    }

    if (msg.type === 'search') {
      if (searching) {
        engine.stopFlag = true;
      }
      searching = true;
      // Rebuild position & repetition history from startFen + uciMoves if supplied
      if (msg.startFen && Array.isArray(msg.moves)) {
        engine.setFen(msg.startFen);
        for (const uci of msg.moves) {
          const from = (uci.charCodeAt(1) - 49) * 8 + (uci.charCodeAt(0) - 97);
          const to = (uci.charCodeAt(3) - 49) * 8 + (uci.charCodeAt(2) - 97);
          const promoChar = uci.length > 4 ? uci[4] : '';
          const promoMap = { n: 1, b: 2, r: 3, q: 4 };
          const promo = promoChar ? promoMap[promoChar] : -1;
          const legal = engine.generateLegalMoves();
          const found = legal.find((m) => moveFrom(m) === from && moveTo(m) === to && movePromo(m) === promo);
          if (found) engine.makeMove(found);
        }
        engine.refreshAcc();
        engine.uPly = 0;
      } else {
        engine.setFen(msg.fen || STARTPOS_FEN);
      }

      const searchId = msg.searchId || 0;
      const result = engine.search({
        timeMs: msg.timeMs ?? 1500,
        maxDepth: msg.maxDepth ?? 40,
        maxNodes: msg.maxNodes ?? 0,
        onInfo: (info) => {
          self.postMessage({ type: 'info', searchId, ...info });
        }
      });

      searching = false;
      self.postMessage({
        type: 'bestmove',
        searchId,
        from: moveFrom(result.bestMove),
        to: moveTo(result.bestMove),
        promo: movePromo(result.bestMove),
        uci: result.uci,
        san: result.san,
        score: result.score,
        mate: result.mate,
        depth: result.depth,
        seldepth: result.seldepth,
        nodes: result.nodes,
        nps: result.nps,
        timeMs: result.timeMs,
        pv: result.pv,
        pvUci: result.pvUci,
        hashfull: result.hashfull,
        bucket: result.bucket
      });
    }
  } catch (err) {
    searching = false;
    self.postMessage({ type: 'error', message: String(err && err.message ? err.message : err) });
  }
};
