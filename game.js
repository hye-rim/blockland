'use strict';
// 오락실 튜토리얼이 '진짜로 일어난 일'을 알아채는 신호 (arcade/public/tutorial.js 가 듣는다. 튜토리얼이 아니면 아무도 안 듣는다)
const tutorialSignal = (type) => window.dispatchEvent(new CustomEvent('arcade:tutorial', { detail: { type } }));

// 블록 영토: 화면·입력·소리. 규칙과 컴퓨터는 logic.js (LOGIC_BL)
(() => {
const L = LOGIC_BL;
const $ = (id) => document.getElementById(id);
const TUT = /[?&]tutorial=1/.test(location.search);
const REC_KEY = 'blocklandRec', WINS_KEY = 'blocklandWins', MUTE_KEY = 'blocklandMuted';
const LEVELS = [{ id: 'easy', name: '쉬움', desc: '아무 데나 놓아요' }, { id: 'normal', name: '보통', desc: '큰 블록과 뻗을 길을 봐요' }, { id: 'hard', name: '어려움', desc: '상대의 대답까지 읽어요' }];
const store = { get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} } };
let rec = (() => { try { const o = JSON.parse(store.get(REC_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (_) { return {}; } })();
let muted = store.get(MUTE_KEY) === '1';
const saveRec = () => { store.set(REC_KEY, JSON.stringify(rec)); store.set(WINS_KEY, String(Object.values(rec).reduce((a, r) => a + (r.w || 0), 0))); };

// ---------- 소리 ----------
let audio = null;
function tone(freq, dur, type = 'sine', vol = 0.08, slide = 0) {
  if (muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const t = audio.currentTime, o = audio.createOscillator(), g2 = audio.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g2.gain.setValueAtTime(vol, t); g2.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g2).connect(audio.destination); o.start(t); o.stop(t + dur);
  } catch (_) {}
}
const seq = (notes, step, type = 'triangle', vol = 0.09) => notes.forEach((f, i) => setTimeout(() => tone(f, step * 0.0009, type, vol), i * step));
const sfx = { pick: () => tone(600, 0.04, 'triangle', 0.05), turn: () => tone(520, 0.04, 'square', 0.04), put: () => tone(300, 0.09, 'triangle', 0.1), cpu: () => tone(240, 0.09, 'triangle', 0.08), bad: () => tone(160, 0.14, 'square', 0.06), win: () => seq([523, 659, 784, 1046, 1318], 120), lose: () => seq([392, 330, 262], 150, 'sawtooth', 0.07) };

// ---------- 상태 ----------
let st = null, level = 'normal', phase = 'title', sel = null, orient = 0, aim = null, timers = [], freshCells = new Set(), gameNo = 0;
const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };
const setMsg = (t) => { $('msg').innerHTML = t; };

function startGame(lv) {
  clearTimers(); level = lv; sel = null; orient = 0; aim = null; freshCells = new Set();
  st = L.newGame({ seed: TUT ? 11 : (Date.now() % 99991) + 1, level: TUT ? 'easy' : lv, first: TUT ? 'you' : (gameNo++ % 2 ? 'cpu' : 'you') });
  phase = 'play'; $('overlay').classList.add('hidden'); render(); tutorialSignal('start');
  if (st.turn === 'cpu') { setMsg('컴퓨터가 먼저 놓아요.'); later(cpuTurn, 800); }
  else setMsg(TUT ? '연습이에요. 컴퓨터는 쉬움으로 둬요.' : '내가 먼저예요. 아래에서 블록을 골라 <b>★ 칸</b>을 덮게 놓아요.');
}

// ---------- 놓을 자리 미리보기 ----------
// 누른 칸이 블록의 가운데쯤 오도록 왼쪽 위 칸을 정한다
function origin() {
  if (sel == null || !aim) return null;
  const shape = L.PIECES[sel].orients[orient]; const h = Math.max(...shape.map((x) => x[0])), w = Math.max(...shape.map((x) => x[1]));
  return { r: aim.r - Math.floor(h / 2), c: aim.c - Math.floor(w / 2) };
}
function previewState() {
  const o = origin(); if (!o) return null;
  const cells = L.cellsOf(sel, orient, o.r, o.c);
  const v = L.check(st, 'you', sel, orient, o.r, o.c);
  return { cells, ok: v.ok, why: v.why, o };
}
const WHY = { start: '첫 블록은 <b>★ 칸</b>을 덮어야 해요.', side: '내 블록과 <b>변으로 닿으면</b> 안 돼요. 모서리로만 닿아요.', corner: '내 블록과 <b>모서리</b>가 닿게 놓아요(파란 점).', taken: '이미 블록이 있는 칸이에요.', bounds: '판 밖으로 나가요.', turn: '내 차례가 아니에요.' };

// ---------- 그리기 ----------
let cellEls = null;
function buildBoard() {
  const b = $('board'); b.innerHTML = ''; cellEls = [];
  for (let i = 0; i < L.CELLS; i++) { const d = document.createElement('div'); d.className = 'bc'; d.onclick = () => tapCell(Math.floor(i / L.N), i % L.N); b.appendChild(d); cellEls.push(d); }
}
function render() {
  const pv = phase === 'play' && st.turn === 'you' ? previewState() : null, pvSet = new Map(); if (pv) pv.cells.forEach(([r, c]) => pvSet.set(L.idx(r, c), pv.ok));
  const myTurn = phase === 'play' && st.turn === 'you' && !st.over;
  const dots = new Set(myTurn ? L.anchors(st.board, 1, st.started.you, 'you') : []);
  const [sr, sc] = L.START.you, [cr, cc] = L.START.cpu;
  for (let i = 0; i < L.CELLS; i++) {
    const v = st.board[i], d = cellEls[i]; let cls = 'bc' + (v === 1 ? ' you' : v === 2 ? ' cpu' : '');
    if (freshCells.has(i)) cls += ' fresh';
    if (v === 0 && dots.has(i)) cls += ' dot';
    if (pvSet.has(i)) cls += pvSet.get(i) ? ' ok-prev' : ' bad-prev';
    d.className = cls;
    d.textContent = (i === L.idx(sr, sc) && !st.started.you && v === 0) ? '★' : (i === L.idx(cr, cc) && !st.started.cpu && v === 0) ? '☆' : '';
    if (d.textContent) d.classList.add('start');
  }
  $('myCells').textContent = st.placed.you; $('cpuCells').textContent = st.placed.cpu;
  const tray = $('tray'); tray.innerHTML = '';
  L.PIECES.filter((p) => !st.used.you[p.id]).sort((a, b) => b.size - a.size || a.id - b.id).forEach((p) => {
    const shape = p.orients[p.id === sel ? orient : 0], h = Math.max(...shape.map((x) => x[0])) + 1, w = Math.max(...shape.map((x) => x[1])) + 1, k = Math.max(h, w);
    const d = document.createElement('div'); d.className = 'pc' + (p.id === sel ? ' sel' : ''); const cs = Math.floor(30 / k);
    d.style.gridTemplateColumns = `repeat(${w}, ${cs}px)`; d.style.gridTemplateRows = `repeat(${h}, ${cs}px)`;
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const i = document.createElement('i'); if (shape.some((x) => x[0] === r && x[1] === c)) i.className = 'on'; d.appendChild(i); }
    d.onclick = () => tapPiece(p.id); tray.appendChild(d);
  });
  const ready = myTurn && sel != null; $('rotBtn').disabled = !ready; $('flipBtn').disabled = !ready; $('putBtn').disabled = !(ready && pv && pv.ok);
  banner();
}
function banner() {
  const b = $('banner'); if (phase !== 'play' || st.over) return;
  if (st.turn !== 'you') b.innerHTML = '컴퓨터 차례…';
  else if (sel == null) b.innerHTML = '내 차례 — <b>블록을 골라요</b>';
  else if (!aim) b.innerHTML = '<b>판에서 놓을 곳</b>을 눌러요 (⟳ 돌리기 · ⇋ 뒤집기)';
  else { const pv = previewState(); b.innerHTML = pv.ok ? '초록이면 &nbsp;<b>✔ 놓기</b>를 눌러요' : (WHY[pv.why] || '여기에는 놓을 수 없어요'); }
}

// ---------- 조작 ----------
const myTurn = () => phase === 'play' && st && !st.over && st.turn === 'you';
function tapPiece(id) {
  if (!myTurn()) return;
  if (sel === id) { sel = null; aim = null; } else { sel = id; orient = 0; tutorialSignal('select'); }
  setMsg(''); sfx.pick(); render();
}
function tapCell(r, c) {
  if (!myTurn()) return;
  if (sel == null) { setMsg('먼저 아래에서 <b>블록</b>을 골라요.'); return; }
  aim = { r, c }; tutorialSignal('aim'); sfx.pick(); render();
}
function turnPiece() { if (!myTurn() || sel == null) return; orient = L.rotateIdx(sel, orient); sfx.turn(); tutorialSignal('rotate'); render(); }
function flipPiece() { if (!myTurn() || sel == null) return; orient = L.flipIdx(sel, orient); sfx.turn(); tutorialSignal('flip'); render(); }
function putPiece() {
  if (!myTurn() || sel == null) return;
  const pv = previewState(); if (!pv) { setMsg('판에서 놓을 곳을 눌러요.'); return; }
  if (!pv.ok) { sfx.bad(); setMsg(WHY[pv.why] || '여기에는 놓을 수 없어요.'); return; }
  const p = sel, r = L.place(st, 'you', p, orient, pv.o.r, pv.o.c); if (!r.ok) { sfx.bad(); return; }
  freshCells = new Set(pv.cells.map(([a, b]) => L.idx(a, b))); sel = null; aim = null; orient = 0; sfx.put(); tutorialSignal('place');
  after('you', r);
}
function after(side, r) {
  const pass = st.events.find((e) => e.t === 'pass');
  render();
  if (st.over) return end();
  setMsg(pass ? (pass.side === 'you' ? '나는 놓을 곳이 없어 건너뛰어요. 컴퓨터가 계속 놓아요.' : '컴퓨터는 놓을 곳이 없어 건너뛰어요. 계속 놓아요.') : (side === 'you' ? '컴퓨터 차례예요.' : '내 차례예요.'));
  if (st.turn === 'cpu') { phase = 'play'; later(cpuTurn, TUT ? 600 : 800); } else phase = 'play';
  render();
}
function cpuTurn() {
  if (!st || st.over || st.turn !== 'cpu') return;
  const m = L.chooseMove(st, 'cpu'); if (!m) return;
  const r = L.place(st, 'cpu', m.p, m.o, m.r, m.c); if (!r.ok) return;
  freshCells = new Set(L.cellsOf(m.p, m.o, m.r, m.c).map(([a, b]) => L.idx(a, b))); sfx.cpu();
  after('cpu', r);
}
function end() {
  phase = 'over'; clearTimers(); sel = null; aim = null; render();
  const w = st.winner, r = rec[level] = rec[level] || { w: 0, l: 0, d: 0 };
  if (!TUT) { if (w === 'you') r.w++; else if (w === 'cpu') r.l++; else r.d++; saveRec(); }
  w === 'you' ? sfx.win() : sfx.lose(); tutorialSignal('over');
  $('banner').innerHTML = w === 'you' ? '🎉 <b>승리!</b>' : w === 'cpu' ? '😢 <b>패배</b>' : '🤝 <b>무승부</b>';
  later(() => {
    const ov = $('overlay'); ov.classList.remove('hidden');
    ov.innerHTML = '<h1>' + (w === 'you' ? '🎉 승리!' : w === 'cpu' ? '😢 패배' : '🤝 무승부') + '</h1><p>내가 차지한 땅 <b>' + st.placed.you + '칸</b> · 컴퓨터 <b>' + st.placed.cpu + '칸</b><br>남은 블록: 나 ' + L.remaining(st, 'you') + '칸 · 컴퓨터 ' + L.remaining(st, 'cpu') + '칸' + (TUT ? '' : '<br>' + LEVELS.find((l) => l.id === level).name + ' 전적 ' + r.w + '승 ' + r.l + '패' + (r.d ? ' ' + r.d + '무' : '')) + '</p><div class="col"><button id="againBtn">한 판 더</button><button class="sub" id="seeBtn">판 다시 보기</button><button class="sub" id="titleBtn">난이도 고르기</button></div>';
    $('againBtn').onclick = () => startGame(level); $('titleBtn').onclick = showTitle; $('seeBtn').onclick = () => ov.classList.add('hidden');
  }, 1300);
}
const RULES = '<p><b>12×12 판</b>에 번갈아 블록(1~5칸짜리 21개)을 놓아요.<br>① 첫 블록은 내 <b>★ 칸</b>을 덮어요.<br>② 그다음부터는 <b>내 블록과 모서리로만</b> 닿아야 하고, <b>변으로 닿으면 안 돼요</b>(파란 점이 놓을 수 있는 모서리).<br>③ 상대 블록과는 어디서든 닿아도 돼요. 길을 막아 상대가 못 놓게 해요.<br>④ 놓을 곳이 없으면 건너뛰고, 둘 다 못 놓으면 끝나요. <b>놓은 칸이 많은 쪽</b>이 이겨요.</p>';
function showHelp() {
  if (phase === 'title') return;
  const prev = phase; phase = 'help'; const ov = $('overlay'); ov.classList.remove('hidden');
  ov.innerHTML = '<h2>규칙</h2>' + RULES + '<div class="col"><button id="closeBtn">계속하기</button></div>';
  $('closeBtn').onclick = () => { phase = prev; ov.classList.add('hidden'); render(); };
}
function showTitle() {
  clearTimers(); phase = 'title';
  const ov = $('overlay'); ov.classList.remove('hidden');
  ov.innerHTML = '<h1>🧩 블록 영토</h1>' + RULES + '<div class="col" id="lv">' + LEVELS.map((l) => '<button data-lv="' + l.id + '">' + l.name + '<small>' + l.desc + (rec[l.id] ? ' · ' + (rec[l.id].w || 0) + '승 ' + (rec[l.id].l || 0) + '패' : '') + '</small></button>').join('') + '</div>';
  ov.querySelectorAll('#lv button').forEach((b) => { b.onclick = () => startGame(b.dataset.lv); });
}

$('homeBtn').onclick = showTitle; $('helpBtn').onclick = showHelp;
$('rotBtn').onclick = turnPiece; $('flipBtn').onclick = flipPiece; $('putBtn').onclick = putPiece;
$('muteBtn').onclick = () => { muted = !muted; store.set(MUTE_KEY, muted ? '1' : '0'); $('muteBtn').textContent = muted ? '🔇' : '🔊'; };
$('muteBtn').textContent = muted ? '🔇' : '🔊';
addEventListener('keydown', (e) => { if (e.key === 'm' || e.key === 'M') $('muteBtn').click(); else if (e.key === 'r' || e.key === 'R') turnPiece(); else if (e.key === 'f' || e.key === 'F') flipPiece(); else if (e.key === 'Enter') putPiece(); });
/* @test-hooks:start */
window.__bl = { get st() { return st; }, get phase() { return phase; }, get orient() { return orient; }, startGame, tapPiece, tapCell, turnPiece, flipPiece, putPiece, cpuTurn, render };
/* @test-hooks:end */

buildBoard(); st = L.newGame({ seed: 1 }); phase = 'title'; render(); $('banner').textContent = ''; showTitle();
})();
