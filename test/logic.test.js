'use strict';

// 블록 영토 규칙·컴퓨터 시험. 실행: node --test (디렉터리)
const test = require('node:test');
const assert = require('node:assert');
const L = require('../logic.js');

// 이름으로 블록을 찾는다: 칸 수와 모양 문자열(예: 'I5' 한 줄 5칸)
const piece = (size, orients) => L.PIECES.findIndex((p) => p.size === size && p.orients.length === orients);
const MONO = 0, DOMINO = 1, VERT = L.PIECES[1].orients.findIndex((o) => o[1][0] === 1), HORIZ = 1 - VERT;   // 두 칸 블록의 세로·가로 모양
function put(st, side, p, o, r, c) { st.turn = side; const v = L.place(st, side, p, o, r, c); assert.ok(v.ok, JSON.stringify(v)); }

test('pieces: 21 blocks, 89 cells in all, every shape listed once with its turns and flips', () => {
  assert.strictEqual(L.PIECES.length, 21); assert.strictEqual(L.TOTAL_CELLS, 89);
  const bySize = [0, 0, 0, 0, 0, 0]; L.PIECES.forEach((p) => bySize[p.size]++);
  assert.deepStrictEqual(bySize.slice(1), [1, 1, 2, 5, 12]);
  assert.deepStrictEqual(L.PIECES.map((p) => p.orients.length).reduce((a, b) => a + b, 0), 91, 'one-sided polyominoes up to size 5: 1+2+6+19+63 = 91');
  const keys = new Set(); for (const p of L.PIECES) for (const o of p.orients) keys.add(p.id + ':' + JSON.stringify(o));
  assert.strictEqual(keys.size, 91);
});

test('turning and flipping stay inside the same block', () => {
  for (const p of L.PIECES) for (let o = 0; o < p.orients.length; o++) {
    const r = L.rotateIdx(p.id, o), f = L.flipIdx(p.id, o); assert.ok(r >= 0 && f >= 0);
    let x = o; for (let i = 0; i < 4; i++) x = L.rotateIdx(p.id, x); assert.strictEqual(x, o, 'four turns come back');
    assert.strictEqual(L.flipIdx(p.id, f), o, 'two flips come back');
  }
});

test('first block must cover your start cell', () => {
  const st = L.newGame({ seed: 1 });
  assert.strictEqual(L.check(st, 'you', MONO, 0, 0, 0).why, 'start');
  assert.strictEqual(L.check(st, 'cpu', MONO, 0, 3, 8).why, 'turn');
  assert.ok(L.check(st, 'you', MONO, 0, 8, 3).ok);
  const d = DOMINO; assert.ok(L.check(st, 'you', d, VERT, 7, 3).ok, 'a domino that covers the start cell'); assert.ok(L.check(st, 'you', d, VERT, 8, 3).ok);
  assert.strictEqual(L.check(st, 'you', d, VERT, 9, 3).why, 'start');
  assert.strictEqual(L.check(st, 'you', d, VERT, 11, 3).why, 'bounds');
});

test('later blocks touch your own only at a corner, never by a side; the foe can touch anywhere', () => {
  const st = L.newGame({ seed: 1 }); put(st, 'you', MONO, 0, 8, 3);
  put(st, 'cpu', MONO, 0, 3, 8);
  assert.strictEqual(L.check(st, 'you', DOMINO, HORIZ, 8, 4).why, 'side', 'next to my block by a side');
  assert.strictEqual(L.check(st, 'you', DOMINO, HORIZ, 5, 5).why, 'corner', 'touches nothing of mine');
  assert.ok(L.check(st, 'you', DOMINO, VERT, 9, 4).ok, 'corner touch');
  st.turn = 'you'; assert.strictEqual(L.check(st, 'you', MONO, 0, 8, 3).why, 'used');
  // 상대 블록 옆에는 변으로 닿아도 된다
  const s2 = L.newGame({ seed: 1 }); put(s2, 'you', MONO, 0, 8, 3); put(s2, 'cpu', MONO, 0, 3, 8); s2.board[L.idx(9, 5)] = 2;
  assert.ok(L.check(s2, 'you', DOMINO, VERT, 9, 4).ok, 'corner of mine and side of the foe is fine');
});

test('blocks cannot overlap and the turn passes to the other side', () => {
  const st = L.newGame({ seed: 1 }); put(st, 'you', MONO, 0, 8, 3);
  assert.strictEqual(st.turn, 'cpu'); assert.strictEqual(st.placed.you, 1);
  st.board[L.idx(9, 4)] = 2; st.turn = 'you'; assert.strictEqual(L.check(st, 'you', DOMINO, VERT, 9, 4).why, 'taken');
});

test('moves lists every legal block and each one passes the check', () => {
  const st = L.newGame({ seed: 2 }); put(st, 'you', piece(5, 8), 0, 7, 3); put(st, 'cpu', piece(4, 2), 0, 3, 8);
  st.turn = 'you'; const mv = L.moves(st, 'you'); assert.ok(mv.length > 50);
  for (const m of mv) assert.ok(L.check(st, 'you', m.p, m.o, m.r, m.c).ok, JSON.stringify(m));
  assert.strictEqual(new Set(mv.map((m) => [m.p, m.o, m.r, m.c].join())).size, mv.length, 'no duplicates');
  // 모든 칸·모양을 직접 해 보아도 같은 수가 나온다
  let n = 0; for (const p of L.PIECES) { if (st.used.you[p.id]) continue; for (let o = 0; o < p.orients.length; o++) for (let r = -4; r < 12; r++) for (let c = -4; c < 12; c++) if (L.check(st, 'you', p.id, o, r, c).ok) n++; }
  assert.strictEqual(n, mv.length);
});

test('a side with no legal block passes, and when neither can place the game ends', () => {
  const st = L.newGame({ seed: 1 }); put(st, 'you', MONO, 0, 8, 3);
  // 컴퓨터의 출발 칸을 막아 버리면 컴퓨터는 놓을 곳이 없다
  st.board[L.idx(3, 8)] = 1; st.turn = 'you';
  const r = L.place(st, 'you', DOMINO, VERT, 9, 4);
  assert.ok(r.ok && r.passed); assert.strictEqual(st.turn, 'you', 'the computer is skipped'); assert.ok(!st.over);
  // 나도 더 놓을 곳이 없으면 끝(마지막 한 칸짜리를 놓고 나면 둘 다 못 놓는다)
  const f = L.newGame({ seed: 1 }); f.started.you = f.started.cpu = true; f.used.you.fill(true); f.used.cpu.fill(true); f.placed.you = 70; f.placed.cpu = 60; f.used.you[MONO] = false;
  f.board[L.idx(5, 5)] = 1; f.turn = 'you'; const done = L.place(f, 'you', MONO, 0, 6, 6); assert.ok(done.ok); assert.ok(f.over); assert.strictEqual(f.winner, 'you');
});

test('the one who placed more cells wins; equal is a draw', () => {
  const mk = (a, b) => { const f = L.newGame({ seed: 1 }); f.started.you = f.started.cpu = true; f.used.you.fill(true); f.used.cpu.fill(true); f.used.you[MONO] = false; f.board[L.idx(5, 5)] = 1; f.placed.you = a; f.placed.cpu = b; f.turn = 'you'; L.place(f, 'you', MONO, 0, 6, 6); return f; };
  assert.strictEqual(mk(51, 52).winner, null); assert.strictEqual(mk(52, 50).winner, 'you'); assert.strictEqual(mk(40, 60).winner, 'cpu');
  assert.strictEqual(L.remaining(mk(50, 52), 'you'), 89 - 51);
});

test('the computer only plays legal blocks and every game ends (all levels, fixed seeds)', () => {
  for (const [a, b] of [['easy', 'hard'], ['normal', 'normal'], ['hard', 'easy']]) for (let seed = 1; seed <= 2; seed++) {
    const st = L.newGame({ seed, first: seed % 2 ? 'you' : 'cpu' }); const lv = { you: a, cpu: b }; let g = 0;
    while (!st.over && g++ < 100) { const s = st.turn; st.level = lv[s]; const m = L.chooseMove(st, s); assert.ok(m, 'has a move'); assert.ok(L.place(st, s, m.p, m.o, m.r, m.c).ok); }
    assert.ok(st.over, `${a}/${b}/${seed}`);
  }
});

test('stronger levels win more (computer against computer, fixed seeds)', () => {
  const games = (A, B, n) => { let a = 0, b = 0; for (let i = 0; i < n; i++) { const swap = i % 2, lv = swap ? { you: B, cpu: A } : { you: A, cpu: B }; const st = L.newGame({ seed: 700 + i, first: (i >> 1) % 2 ? 'you' : 'cpu' }); let g = 0; while (!st.over && g++ < 100) { const s = st.turn; st.level = lv[s]; const m = L.chooseMove(st, s); L.place(st, s, m.p, m.o, m.r, m.c); } const wa = swap ? 'cpu' : 'you'; if (st.winner === wa) a++; else if (st.winner) b++; } return [a, b]; };
  const [n1, e1] = games('normal', 'easy', 12); assert.ok(n1 > e1 * 3, `normal ${n1} vs easy ${e1}`);
  const [h2, n2] = games('hard', 'normal', 24); assert.ok(h2 > n2 * 1.2, `hard ${h2} vs normal ${n2}`);
});
