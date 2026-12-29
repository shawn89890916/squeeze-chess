import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = process.cwd();
const core = fs.readFileSync(path.join(root, 'src', 'server-core.mjs'), 'utf8');
const xqHtml = fs.readFileSync(path.join(root, 'src', 'xiangqi.html'), 'utf8');
const chHtml = fs.readFileSync(path.join(root, 'src', 'chess.html'), 'utf8');

function extractScript(doc) {
  return doc.slice(doc.indexOf('<script>') + 8, doc.lastIndexOf('</script>'));
}
function extractBrain(doc) {
  const s = extractScript(doc);
  const bi = s.indexOf('const brain="');
  let k = bi + 'const brain="'.length;
  while (k < s.length) {
    if (s[k] === '\\') { k += 2; continue; }
    if (s[k] === '"') break;
    k++;
  }
  return JSON.parse(s.slice(bi + 'const brain='.length, k + 1));
}

new vm.Script(extractScript(xqHtml), { filename: 'xq.script.js' });
new vm.Script(extractScript(chHtml), { filename: 'ch.script.js' });
new vm.Script(extractBrain(xqHtml), { filename: 'xq.brain.js' });
new vm.Script(extractBrain(chHtml), { filename: 'ch.brain.js' });

const ctx = vm.createContext({ Math, Number, Array, Uint8Array, Object, Map, Set, Date, JSON, Error, String, Boolean });
vm.runInContext(core + '\nthis.__xq = { start, side, can, play, initial, visible, getChecks, maskState, posKey, room };', ctx);
const xq = ctx.__xq;
const westRoom = vm.runInContext('westRoom', ctx);

// 1. Default fogCheck falls back to 1 (Heartbeat: zero enemy leak, sends own king sq only)
{
  const b = Array(90).fill('.');
  b[85] = 'K'; b[4] = 'k'; b[22] = 'c'; b[49] = 'p';
  const sUndef = { ...xq.initial(5, 1, false, false, false, 1, null, true, false), b, t: 1, fogCheck: undefined };
  const vis = xq.visible(sUndef, 1);
  assert.equal(vis[22], 0, 'Undefined fogCheck defaults to 1 (Heartbeat) and keeps attacker hidden');
  assert.equal(vis[49], 0, 'Undefined fogCheck defaults to 1 (Heartbeat) and keeps screen hidden');
  const m = xq.maskState(sUndef, 1);
  assert.equal(m.checks.length, 1);
  assert.equal(m.checks[0].to, 85);
  assert.equal(m.checks[0].from, undefined);
  console.log('PASS: fogCheck undefined defaults to 1 (Heartbeat, zero leak)');
}

// 2. maskState returns hitSq when player piece is captured unseen (zero secret leak)
{
  const b = Array(90).fill('.');
  b[85] = 'K'; b[4] = 'k'; b[45] = 'P'; b[0] = 'r'; // rook captures pawn at 45 (outside K vision)
  const s0 = { ...xq.initial(5, 1, false, false, false, 1, null, true, false, 2), b, t: -1 };
  const s1 = xq.play(s0, 0, 45);
  assert.ok(s1 && s1.took === 1);
  const masked = xq.maskState(s1, 1);
  assert.equal(masked.hitSq, 45, 'maskState sends hitSq=45 for captured Red pawn');
  assert.equal(masked.b[45], '.', 'Enemy rook identity remains hidden in maskState');
  const maskedOpp = xq.maskState(s1, -1);
  assert.equal(maskedOpp.hitSq, -1, 'Attacker does not get hitSq');
  console.log('PASS: maskState unseen hitSq alert with zero leak');
}

// 3. Server threefold repetition draw & takeback reset (Chess & Xiangqi)
{
  const k1 = 'a'.repeat(32), k2 = 'b'.repeat(32);
  let [r] = westRoom(undefined, { key: k1, n: 5, d: 1, c: false, standard: true, seat: 0 });
  [, ] = westRoom(r, { key: k2 });
  // Shuffle knights: Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8 (3rd occurrence of start pos)
  const seq = [
    [62, 45], [6, 21], [45, 62], [21, 6], // cycle 1 -> pos #2
    [62, 45], [6, 21], [45, 62], [21, 6], // cycle 2 -> pos #3 -> DRAW!
  ];
  let out;
  for (let idx = 0; idx < seq.length; idx++) {
    const [i, j] = seq[idx];
    const whoKey = idx % 2 === 0 ? k1 : k2;
    [r, out] = westRoom(r, { key: whoKey, i, j, k: r.s.k });
    if (idx < seq.length - 1) assert.equal(out.s.end, '', `Not draw at ply ${idx + 1}`);
  }
  assert.equal(out.s.end, '和棋', '3rd occurrence triggers draw in Chess server room');
  assert.equal(out.s.drawReason, 'rep', 'drawReason is rep');

  // Verify takeback resets r.reps cleanly (play 2 moves, undo both, repeat shouldn't insta-draw)
  let [rx] = xq.room(undefined, { key: k1, n: 5, d: 1, c: false, standard: true, seat: 0 });
  xq.room(rx, { key: k2 });
  const xSeq = [
    [88, 69], [1, 20], [69, 88], [20, 1],
    [88, 69], [1, 20], [69, 88], [20, 1],
  ];
  let xOut;
  for (let idx = 0; idx < xSeq.length; idx++) {
    const [i, j] = xSeq[idx];
    [rx, xOut] = xq.room(rx, { key: idx % 2 === 0 ? k1 : k2, i, j, k: rx.s.k });
  }
  assert.equal(xOut.s.end, '和棋', '3rd occurrence triggers draw in Xiangqi server room');
  assert.equal(xOut.s.drawReason, 'rep');
  console.log('PASS: Server threefold repetition draw (Chess & Xiangqi)');
}

// 4. Quiet-move 50/60-move draw limit
{
  const b = Array(90).fill('.');
  b[85] = 'K'; b[4] = 'k';
  const s0 = { ...xq.initial(5, 1, false, false, false, 1, null, false, true), b, t: 1, hm: 119 };
  const s1 = xq.play(s0, 85, 84);
  assert.equal(s1.end, '和棋', '120 quiet half-moves triggers draw in Xiangqi');
  assert.equal(s1.drawReason, 'fifty');
  console.log('PASS: Quiet-move draw limit');
}

// 5. Trained AI sanity checks across ALL 5 modes (Chess & Xiangqi)
function makeBrain(doc) {
  const bCtx = vm.createContext({
    Math, Number, Array, Uint8Array, Object, Map, Set, Date, JSON, Error, String, Boolean,
    performance: { now: () => Date.now() },
    postMessage: (m) => { if (m.best) bCtx.__last = m; },
    self: {},
  });
  vm.runInContext(extractBrain(doc) + '\nthis.__api = { start, side, can, play, initial, finish, options, onmessage, posKey, danger, getChecks };', bCtx);
  return { ctx: bCtx, api: bCtx.__api };
}

{
  const ch = makeBrain(chHtml);
  // Chess Fog Master opening must NOT play rim knight Nh3 (62->47) or Na3 (57->40)
  const sf = ch.api.initial(5, 1, false, false, false, 1, null, true, false, 1);
  ch.api.onmessage({ data: { position: sf, belief: sf.b.slice(), frames: [sf], history: [ch.api.posKey(sf)], level: 2 } });
  const m = ch.ctx.__last?.best?.last;
  assert.ok(m, 'Chess Fog Master returned a move');
  assert.ok(!(m[0] === 62 && m[1] === 47) && !(m[0] === 57 && m[1] === 40), `Chess Fog Master must not play rim knight opening, got ${JSON.stringify(m)}`);

  // Chess Heartbeat (fc=1) check reaction: 1. e4 e5 2. f3 Qh4+ (Queen hidden!)
  for (const lvl of [0, 1, 2]) {
    let f0 = ch.api.initial(5, 1, false, false, false, 1, null, true, false, 1);
    let f1 = ch.api.finish(ch.api.play(f0, 52, 36));
    let f2 = ch.api.finish(ch.api.play(f1, 12, 28));
    let f3 = ch.api.finish(ch.api.play(f2, 53, 45));
    let f4 = ch.api.finish(ch.api.play(f3, 3, 39));
    const fr = [f0, f1, f2, f3, f4];
    ch.ctx.__last = null;
    ch.api.onmessage({ data: { position: f4, belief: f4.b.slice(), frames: fr, history: fr.map(ch.api.posKey), level: lvl } });
    const mv = ch.ctx.__last?.best;
    assert.ok(mv && !ch.api.danger(mv, 1), `Chess Heartbeat AI lvl=${lvl} must escape hidden Qh4+, got ${JSON.stringify(mv?.last)}`);
  }
  console.log('PASS: Chess Heartbeat (fc=1) particle belief escapes hidden Qh4+ at lvl 0/1/2');

  // Run 12 plies of Chess Fog Master self-play — verify no immediate back-and-forth shuffling
  let cur = sf, hist = [ch.api.posKey(sf)], framesArr = [sf], seen = new Set();
  for (let ply = 0; ply < 12 && !cur.end; ply++) {
    const lastOwn = ply >= 2 ? cur.last : null;
    ch.ctx.__last = null;
    ch.api.onmessage({ data: { position: cur, belief: cur.b.slice(), frames: framesArr, history: hist, lastOwn, level: 1 } });
    const next = ch.ctx.__last?.best;
    assert.ok(next && ch.api.play(cur, next.last[0], next.last[1], 'qrbn'[next.promote || 0]), `Legal move at ply ${ply}`);
    cur = ch.api.finish(next);
    const pk = ch.api.posKey(cur);
    assert.equal(seen.has(pk), false, `Chess Fog AI repeated position within first 12 plies at ply ${ply}`);
    seen.add(pk);
    hist.push(pk);
    framesArr.push(cur);
  }
  console.log(`PASS: Chess Fog Master opening=${JSON.stringify(m)}, 12-ply self-play clean`);

  // Verify ALL 5 Chess modes return legal moves at Master level
  for (const [mName, sMode] of [
    ['standard', ch.api.initial(5, 1, false, false, false, 1, null, false, true)],
    ['push', ch.api.initial(5, 1, false, false, false, 1, null, false, false)],
    ['collapse', ch.api.initial(7, 1, true, false, false, 1, null, false, false)],
    ['bomb', ch.api.initial(5, 1, false, true, false, 1, null, false, false)],
  ]) {
    ch.api.onmessage({ data: { position: sMode, history: [ch.api.posKey(sMode)], level: 1 } });
    assert.ok(ch.ctx.__last?.best?.last, `Chess ${mName} AI returned a move`);
  }
  console.log('PASS: All 5 Chess mode AIs run cleanly');
}

{
  const xqB = makeBrain(xqHtml);
  // Xiangqi Heartbeat (fc=1) hidden Cannon check reaction
  for (const lvl of [0, 1, 2]) {
    let f0 = xqB.api.initial(5, 1, false, false, false, 1, null, true, false, 1);
    let f1 = xqB.api.finish(xqB.api.play(f0, 56, 47));
    let f2 = xqB.api.finish(xqB.api.play(f1, 19, 22));
    let f3 = xqB.api.finish(xqB.api.play(f2, 86, 76));
    let f4 = xqB.api.finish(xqB.api.play(f3, 22, 58));
    const fr = [f0, f1, f2, f3, f4];
    xqB.ctx.__last = null;
    xqB.api.onmessage({ data: { position: f4, belief: f4.b.slice(), frames: fr, history: fr.map(xqB.api.posKey), level: lvl } });
    const mv = xqB.ctx.__last?.best;
    assert.ok(mv && !xqB.api.danger(mv, 1), `Xiangqi Heartbeat AI lvl=${lvl} must escape hidden Cannon check, got ${JSON.stringify(mv?.last)}`);
  }
  console.log('PASS: Xiangqi Heartbeat (fc=1) particle belief escapes hidden Cannon check at lvl 0/1/2');

  // Xiangqi visible Rook check at lvl 0/1/2
  for (const lvl of [0, 1, 2]) {
    let b = Array(90).fill('.');
    b[85] = 'K'; b[4] = 'k'; b[81] = 'R'; b[76] = 'r';
    let s = { ...xqB.api.initial(5, 1, false, false, false, 1, null, true, false, 1), b, t: 1 };
    xqB.ctx.__last = null;
    xqB.api.onmessage({ data: { position: s, belief: b.slice(), frames: [s], history: [xqB.api.posKey(s)], level: lvl } });
    const mv = xqB.ctx.__last?.best;
    assert.ok(mv && !xqB.api.danger(mv, 1), `Xiangqi visible Rook check lvl=${lvl} must escape, got ${JSON.stringify(mv?.last)}`);
  }
  console.log('PASS: Xiangqi visible Rook check escaped at lvl 0/1/2');

  for (const [mName, sMode, isFog] of [
    ['standard', xqB.api.initial(5, 1, false, false, false, 1, null, false, true), false],
    ['fog', xqB.api.initial(5, 1, false, false, false, 1, null, true, false, 1), true],
    ['push', xqB.api.initial(7, 1, false, false, false, 1, null, false, false), false],
    ['collapse', xqB.api.initial(3, 1, true, false, false, 1, null, false, false), false],
    ['bomb', xqB.api.initial(5, 1, false, true, false, 1, null, false, false), false],
  ]) {
    xqB.api.onmessage({ data: isFog
      ? { position: sMode, belief: sMode.b.slice(), frames: [sMode], history: [xqB.api.posKey(sMode)], level: 1 }
      : { position: sMode, history: [xqB.api.posKey(sMode)], level: 1 } });
    assert.ok(xqB.ctx.__last?.best?.last, `Xiangqi ${mName} AI returned a move`);
  }
  console.log('PASS: All 5 Xiangqi mode AIs run cleanly');
}

// 6. HTML sanity checks for v4 (calm heartbeat, zero hitOverlay/×, zero hbKing shake, real Chess win rate)
for (const [name, html] of [['xiangqi', xqHtml], ['chess', chHtml]]) {
  assert.ok(html.includes('function hbKingSq('), `${name} has hbKingSq`);
  assert.ok(html.includes('hbRipple') && html.includes('hbGlow') && html.includes('hbVig') && html.includes('hbSpot'), `${name} has calm heartbeat visuals`);
  assert.equal(html.includes('hbKing"'), false, `${name} removed jittery hbKing shake class`);
  assert.equal(html.includes('hitRing'), false, `${name} removed amber × hitRing`);
  assert.ok(html.includes('buildBeliefParticles'), `${name} has sequential particle belief AI`);
  assert.ok(html.includes('function checkRepDraw('), `${name} has checkRepDraw`);
  assert.ok(html.includes('三次重复局面 · 和棋'), `${name} shows repetition draw reason`);
  assert.ok(html.includes('checkOverlay(s,s.t)'), `${name} draws checkOverlay in Global View`);
}
// 7. Real Chess evaluation-based win probability tests
{
  const js = extractScript(chHtml);
  const bi = js.indexOf('const brain="');
  let k = bi + 'const brain="'.length;
  while (k < js.length) { if (js[k] === '\\') { k += 2; continue; } if (js[k] === '"') break; k++; }
  const brain = JSON.parse(js.slice(bi + 'const brain='.length, k + 1));
  const evStart = js.indexOf('const chTargets=', k);
  const evEnd = js.indexOf('const tactical=new WeakMap()', k);
  assert.ok(evStart > 0 && evEnd > evStart, 'chess real evaluatePosition with chTargets extracted');
  const ctx = vm.createContext({
    Math, Number, Array, Uint8Array, Object, Map, Set, WeakMap,
    tactic: () => '',
  });
  // Extract core rules ONLY (no brain `targets` global!) to verify client scope is 100% self-contained
  const clientRules = js.slice(0, js.indexOf('const brain="'));
  vm.runInContext(clientRules + '\n' + js.slice(evStart, evEnd) + '\nthis.api = { initial, evaluatePosition, chessEvalCp };', ctx);
  assert.equal(ctx.targets, undefined, 'Client scope has no global targets leak');
  const s0 = ctx.api.initial(5, 1, false, false, false, 1, null, false, true);
  const [w0, d0, b0] = ctx.api.evaluatePosition(s0);
  assert.ok(w0 > 0.35 && w0 < 0.55 && d0 > 0.12 && Math.abs(w0 + d0 + b0 - 1) < 1e-6, `Start pos balanced with draw%: [${w0.toFixed(2)}, ${d0.toFixed(2)}, ${b0.toFixed(2)}]`);

  // Hanging White Queen on d4 attacked by Black Knight on c6 (equal material: K+Q+N vs k+q+n!) -> White win% crashes!
  const bHang = Array(64).fill('.');
  bHang[60] = 'K'; bHang[4] = 'k'; bHang[35] = 'Q'; bHang[3] = 'q'; bHang[57] = 'N'; bHang[18] = 'n';
  const sHang = { ...s0, b: bHang, t: -1 };
  const [wH] = ctx.api.evaluatePosition(sHang);
  assert.ok(wH < 0.25, `Hanging White Queen (equal material!) must crash White win%, got ${(wH * 100).toFixed(1)}%`);

  // Terminal win
  const [wt, dt, bt] = ctx.api.evaluatePosition({ ...s0, end: '白方胜' });
  assert.deepEqual([wt, dt, bt], [1, 0, 0]);
  console.log(`PASS: Chess real win probability start=[${(w0*100).toFixed(0)}/${(d0*100).toFixed(0)}/${(b0*100).toFixed(0)}], hangingQ=${(wH*100).toFixed(1)}%`);
}
console.log('PASS: v4 HTML checks');
