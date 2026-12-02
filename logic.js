'use strict';
// 블록 영토: 12×12 판에 1~5칸짜리 블록 21개(모든 모양)를 놓아 땅을 넓히는 2인 대결.
// 첫 블록은 내 출발 칸을 덮고, 그다음부터는 내 블록과 모서리로만 닿아야 한다(변으로 닿으면 안 됨). 상대 블록과는 어디서든 닿아도 된다.
// 놓을 곳이 없으면 건너뛰고, 둘 다 못 놓으면 끝. 놓은 칸이 많은(남은 칸이 적은) 쪽이 이긴다.
// 규칙·컴퓨터는 화면 없이 여기서 (LOGIC_BL).
const LOGIC_BL = (() => {
  const N = 12, CELLS = N * N;
  const START = { you: [8, 3], cpu: [3, 8] };                      // [행, 열]. 첫 블록이 덮어야 하는 칸
  const NUM = { you: 1, cpu: 2 };
  const other = (s) => (s === 'you' ? 'cpu' : 'you');

  function rng(seed) {
    let t = (seed >>> 0) || 1;
    return () => {
      t = (t + 0x6D2B79F5) | 0;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- 블록 모양 ----------
  const norm = (cells) => { const mr = Math.min(...cells.map((x) => x[0])), mc = Math.min(...cells.map((x) => x[1])); return cells.map(([r, c]) => [r - mr, c - mc]).sort((a, b) => a[0] - b[0] || a[1] - b[1]); };
  const key = (cells) => norm(cells).map((x) => x.join(',')).join(';');
  const rot = (cells) => norm(cells.map(([r, c]) => [c, -r]));           // 오른쪽으로 90도
  const flip = (cells) => norm(cells.map(([r, c]) => [r, -c]));         // 좌우 뒤집기
  function orientations(cells) {                                         // 돌리고 뒤집어서 나오는 서로 다른 모양들(최대 8개)
    const seen = new Map(); let cur = norm(cells);
    for (let f = 0; f < 2; f++) { for (let i = 0; i < 4; i++) { seen.set(key(cur), cur); cur = rot(cur); } cur = flip(cur); }
    return [...seen.values()].sort((a, b) => (key(a) < key(b) ? -1 : 1));
  }
  const PIECES = (() => {                                                 // 1~5칸 폴리오미노 21개(돌리고 뒤집은 것은 같은 블록)
    let level = [[[0, 0]]]; const all = [level[0]];
    for (let size = 2; size <= 5; size++) {
      const seen = new Map();
      for (const shape of level) for (const [r, c] of shape) for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nr = r + dr, nc = c + dc; if (shape.some(([a, b]) => a === nr && b === nc)) continue;
        const ns = norm(shape.concat([[nr, nc]])), k = orientations(ns)[0].map((x) => x.join(',')).join(';');
        if (!seen.has(k)) seen.set(k, ns);
      }
      level = [...seen.values()].sort((a, b) => (key(orientations(a)[0]) < key(orientations(b)[0]) ? -1 : 1)); all.push(...level);
    }
    return all.map((cells, id) => ({ id, size: cells.length, orients: orientations(cells) }));
  })();
  const TOTAL_CELLS = PIECES.reduce((a, p) => a + p.size, 0);
  const orientIndex = (p, cells) => { const k = key(cells); return PIECES[p].orients.findIndex((o) => key(o) === k); };
  const rotateIdx = (p, o) => orientIndex(p, rot(PIECES[p].orients[o]));
  const flipIdx = (p, o) => orientIndex(p, flip(PIECES[p].orients[o]));

  // ---------- 판 ----------
  function newGame(opts = {}) {
    return {
      board: new Array(CELLS).fill(0), used: { you: new Array(PIECES.length).fill(false), cpu: new Array(PIECES.length).fill(false) },
      placed: { you: 0, cpu: 0 }, started: { you: false, cpu: false }, turn: opts.first || 'you', level: opts.level || 'normal',
      rand: opts.rand || rng((opts.seed || 1) + 7), over: false, winner: null, events: [], moves: { you: 0, cpu: 0 }, last: null,
    };
  }
  const idx = (r, c) => r * N + c;
  const inside = (r, c) => r >= 0 && r < N && c >= 0 && c < N;
  const SIDE4 = [[1, 0], [-1, 0], [0, 1], [0, -1]], DIAG4 = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

  // 한 편의 '변으로 닿는 칸'과 '모서리로 닿는 칸' 표시
  function marks(board, num) {
    const side = new Uint8Array(CELLS), diag = new Uint8Array(CELLS);
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (board[idx(r, c)] !== num) continue;
      for (const [dr, dc] of SIDE4) if (inside(r + dr, c + dc)) side[idx(r + dr, c + dc)] = 1;
      for (const [dr, dc] of DIAG4) if (inside(r + dr, c + dc)) diag[idx(r + dr, c + dc)] = 1;
    }
    return { side, diag };
  }
  // 놓을 수 있는 모서리 칸(비어 있고, 내 블록과 변으로 안 닿고, 모서리로 닿는 칸)
  function anchors(board, num, started, side) {
    if (!started) { const [r, c] = START[side]; return board[idx(r, c)] === 0 ? [idx(r, c)] : []; }
    const m = marks(board, num), out = [];
    for (let i = 0; i < CELLS; i++) if (board[i] === 0 && !m.side[i] && m.diag[i]) out.push(i);
    return out;
  }
  const cellsOf = (p, o, r, c) => PIECES[p].orients[o].map(([a, b]) => [a + r, b + c]);

  function check(st, side, p, o, r, c) {
    if (st.over) return { ok: false, why: 'over' };
    if (st.turn !== side) return { ok: false, why: 'turn' };
    if (!PIECES[p] || !PIECES[p].orients[o]) return { ok: false, why: 'piece' };
    if (st.used[side][p]) return { ok: false, why: 'used' };
    const cells = cellsOf(p, o, r, c);
    for (const [a, b] of cells) { if (!inside(a, b)) return { ok: false, why: 'bounds' }; if (st.board[idx(a, b)] !== 0) return { ok: false, why: 'taken' }; }
    const num = NUM[side];
    if (!st.started[side]) { const [sr, sc] = START[side]; if (!cells.some(([a, b]) => a === sr && b === sc)) return { ok: false, why: 'start' }; return { ok: true }; }
    let corner = false;
    for (const [a, b] of cells) {
      for (const [dr, dc] of SIDE4) if (inside(a + dr, b + dc) && st.board[idx(a + dr, b + dc)] === num) return { ok: false, why: 'side' };
      for (const [dr, dc] of DIAG4) if (inside(a + dr, b + dc) && st.board[idx(a + dr, b + dc)] === num) corner = true;
    }
    return corner ? { ok: true } : { ok: false, why: 'corner' };
  }

  // 놓을 수 있는 모든 수 [{p, o, r, c}] (limitOne 이면 하나만 찾으면 멈춤)
  function moves(st, side, limitOne = false) {
    const num = NUM[side], board = st.board, out = [], seen = new Set();
    const m = st.started[side] ? marks(board, num) : null;
    const anch = anchors(board, num, st.started[side], side);
    for (let p = PIECES.length - 1; p >= 0; p--) {
      if (st.used[side][p]) continue;
      for (let o = 0; o < PIECES[p].orients.length; o++) {
        const shape = PIECES[p].orients[o];
        for (const a of anch) {
          const ar = Math.floor(a / N), ac = a % N;
          for (const [kr, kc] of shape) {
            const r = ar - kr, c = ac - kc; let ok = true;
            for (const [x, y] of shape) { const rr = x + r, cc = y + c; if (!inside(rr, cc) || board[idx(rr, cc)] !== 0 || (m && m.side[idx(rr, cc)])) { ok = false; break; } }
            if (!ok) continue;
            const k = ((p * 8 + o) * N + r) * N + c; if (seen.has(k)) continue; seen.add(k);
            out.push({ p, o, r, c }); if (limitOne) return out;
          }
        }
      }
    }
    return out;
  }
  const hasMove = (st, side) => moves(st, side, true).length > 0;

  function put(st, side, p, o, r, c) {
    const num = NUM[side];
    for (const [a, b] of cellsOf(p, o, r, c)) st.board[idx(a, b)] = num;
    st.used[side][p] = true; st.placed[side] += PIECES[p].size; st.started[side] = true; st.moves[side]++;
  }
  function place(st, side, p, o, r, c) {
    const v = check(st, side, p, o, r, c); if (!v.ok) return v;
    put(st, side, p, o, r, c); st.events = []; st.last = { side, p, o, r, c };
    const foe = other(side);
    if (hasMove(st, foe)) st.turn = foe;
    else if (hasMove(st, side)) { st.turn = side; st.events.push({ t: 'pass', side: foe }); }
    else finish(st);
    return { ok: true, passed: st.events.length > 0 };
  }
  function finish(st) {
    st.over = true; st.turn = null;
    const d = st.placed.you - st.placed.cpu; st.winner = d > 0 ? 'you' : d < 0 ? 'cpu' : null;
  }
  const remaining = (st, side) => TOTAL_CELLS - st.placed[side];

  // ---------- 컴퓨터 ----------
  // 판의 점수(side 입장): 놓은 칸 차이 + 모서리 칸(앞으로 놓을 자리) 수 차이 + 가운데 쪽으로 퍼졌는지
  function evalBoard(board, placed, side, W) {
    const me = NUM[side], foe = NUM[other(side)];
    return (placed[side] - placed[other(side)]) * W.size + (anchorCount(board, me) * (W.own || W.corner) - anchorCount(board, foe) * (W.foe || W.corner));
  }
  function anchorCount(board, num) {
    const m = marks(board, num); let n = 0;
    for (let i = 0; i < CELLS; i++) if (board[i] === 0 && !m.side[i] && m.diag[i]) n++;
    return n;
  }
  const W_NORMAL = { size: 3, corner: 1 }, W_HARD = { size: 3, corner: 1 }, HK = 14, NOISE = 6;
  function tryMove(st, side, mv, fn) {                          // 임시로 놓고 fn 을 부른 뒤 되돌린다
    const num = NUM[side], cs = cellsOf(mv.p, mv.o, mv.r, mv.c), wasStarted = st.started[side];
    for (const [a, b] of cs) st.board[idx(a, b)] = num;
    st.used[side][mv.p] = true; st.placed[side] += PIECES[mv.p].size; st.started[side] = true;
    const v = fn();
    for (const [a, b] of cs) st.board[idx(a, b)] = 0;
    st.used[side][mv.p] = false; st.placed[side] -= PIECES[mv.p].size; st.started[side] = wasStarted;
    return v;
  }
  function chooseMove(st, side) {
    const all = moves(st, side); if (!all.length) return null;
    const rand = st.rand, level = st.level;
    if (level === 'easy') return all[Math.floor(rand() * all.length)];
    const W = level === 'hard' ? W_HARD : W_NORMAL, foe = other(side);
    const scored = all.map((mv) => ({ mv, v: tryMove(st, side, mv, () => evalBoard(st.board, st.placed, side, W)) + rand() * (level === 'normal' ? NOISE : 0.01) }));
    scored.sort((a, b) => b.v - a.v);
    if (level === 'normal') return scored[0].mv;
    // 어려움: 점수가 높은 후보 몇 개를 골라, 상대가 가장 잘 받아칠 때의 점수까지 따져 본다
    let best = null;
    for (const cand of scored.slice(0, HK)) {
      const v = tryMove(st, side, cand.mv, () => {
        const replies = moves(st, foe); if (!replies.length) return evalBoard(st.board, st.placed, side, W) + 6;   // 상대가 못 놓으면 한 번 더 둔다
        let worst = Infinity;
        for (const rp of replies) { const e = tryMove(st, foe, rp, () => evalBoard(st.board, st.placed, side, W)); if (e < worst) worst = e; }
        return worst;
      });
      if (!best || v > best.v) best = { mv: cand.mv, v };
    }
    return best.mv;
  }

  return { N, CELLS, START, NUM, PIECES, TOTAL_CELLS, rng, other, idx, orientIndex, rotateIdx, flipIdx, cellsOf, newGame, check, moves, hasMove, place, remaining, anchors, anchorCount, chooseMove };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = LOGIC_BL;
