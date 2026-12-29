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

// 0. Syntax check extracted client scripts & brains & worker lan() output
new vm.Script(extractScript(xqHtml), { filename: 'xiangqi.script.js' });
new vm.Script(extractScript(chHtml), { filename: 'chess.script.js' });
new vm.Script(extractBrain(xqHtml), { filename: 'xiangqi.brain.js' });
new vm.Script(extractBrain(chHtml), { filename: 'chess.brain.js' });
console.log('PASS: syntax checks for xiangqi/chess client scripts & AI brains');

// Load server-core into a sandbox and expose internal helpers for testing
const serverCtx = vm.createContext({ Math, Number, Array, Uint8Array, Object, Map, Set, Date, JSON, Error, String, Boolean });
vm.runInContext(
  core + '\nthis.__xq = { start, side, can, play, moves, finish, initial, visible, maskState, room };',
  serverCtx
);
const xq = serverCtx.__xq;
const westRoom = vm.runInContext('westRoom', serverCtx);

// Load Chess rules separately from client brain/script for unit tests
const chBrain = extractBrain(chHtml);
const chCtx = vm.createContext({
  Math, Number, Array, Uint8Array, Object, Map, Set, Date, JSON, Error, String, Boolean,
  performance: { now: () => Date.now() },
  postMessage: (m) => { chCtx.__lastMsg = m; },
  self: {},
});
vm.runInContext(
  chBrain + '\nthis.__ch = { start, side, can, play, moves, finish, initial, visible, castleOK, onmessage };',
  chCtx
);
const ch = chCtx.__ch;

// Load Xiangqi AI brain
const xqBrain = extractBrain(xqHtml);
const xqBrainCtx = vm.createContext({
  Math, Number, Array, Uint8Array, Object, Map, Set, Date, JSON, Error, String, Boolean,
  performance: { now: () => Date.now() },
  postMessage: (m) => { xqBrainCtx.__lastMsg = m; },
  self: {},
});
vm.runInContext(xqBrain + '\nthis.__xqBrain = { onmessage, play, visible, initial, side };', xqBrainCtx);

// Build belief helper test
const xqClientBeliefSrc = extractScript(xqHtml);
const bStart = xqClientBeliefSrc.indexOf('function buildBelief(');
const bEnd = xqClientBeliefSrc.indexOf('const brain=');
vm.runInContext(xqClientBeliefSrc.slice(bStart, bEnd), xqBrainCtx);

const chClientBeliefSrc = extractScript(chHtml);
const cbStart = chClientBeliefSrc.indexOf('function buildBelief(');
const cbEnd = chClientBeliefSrc.indexOf('const brain=');
vm.runInContext(chClientBeliefSrc.slice(cbStart, cbEnd), chCtx);

// --- 1. Xiangqi Fog rules ---
{
  const s0 = xq.initial(5, 1, false, false, false, 1, null, true);
  assert.equal(s0.fog, true);
  assert.equal(s0.classic, true);
  assert.equal(s0.freedom, 0);
  assert.equal(s0.flying, true);

  const vr = xq.visible(s0, 1);
  assert.equal(vr.length, 90);
  // Red back rank visible; black back rank mostly hidden
  assert.equal(vr[85], 1, 'Red General visible');
  assert.equal(vr[4], 0, 'Black General hidden initially');
  // Red Cannon at 64 (row 7 col 1) sees empty squares up to black pawn? Actually col 1 has black cannon at 19!
  assert.equal(vr[64], 1, 'Red cannon square visible');
  assert.equal(vr[55], 1, 'Square in front of cannon visible');
  assert.equal(vr[46], 1, 'Square in front of cannon visible');
  // Black cannon at 19 is NOT capturable (0 screens), so cannon sees 19? Wait: can() requires count===+(c && occupied).
  // For cannon at 64 moving to 19, b[19]!=='.' so count must be 1, count is 0 -> cannot capture! So 19 is hidden!
  assert.equal(vr[19], 0, 'Enemy cannon without screen cannot be captured and stays hidden');
  // Spectator sees nothing
  const vs = xq.visible(s0, 0);
  assert.equal(vs.reduce((a, b) => a + b, 0), 0, 'Spectator sees 0 squares');

  // Test Cannon jumping over a screen to see capturable enemy, and Horse blocked leg
  const b = Array(90).fill('.');
  b[85] = 'K'; b[4] = 'k';
  b[70] = 'C'; // row 7 col 7
  b[43] = 'p'; // row 4 col 7 (screen)
  b[16] = 'r'; // row 1 col 7 (target behind screen)
  b[7] = 'n';  // behind target
  const sc = { ...s0, b };
  const vc = xq.visible(sc, 1);
  assert.equal(vc[52], 1, 'Cannon sees empty square before screen');
  assert.equal(vc[16], 1, 'Cannon sees capturable target behind screen');
  assert.equal(vc[7], 0, 'Square behind target stays hidden');

  // Horse blocked leg
  const bh = Array(90).fill('.');
  bh[85] = 'K'; bh[4] = 'k';
  bh[49] = 'H'; // row 5 col 4
  bh[40] = 'p'; // row 4 col 4 blocks upward horse legs (30, 32)
  const vh = xq.visible({ ...s0, b: bh }, 1);
  assert.equal(vh[30], 0, 'Blocked horse cannot see 30');
  assert.equal(vh[32], 0, 'Blocked horse cannot see 32');
  assert.equal(vh[42], 1, 'Unblocked side horse jump visible');

  // Flying General sightline
  const bf = Array(90).fill('.');
  bf[85] = 'K'; bf[4] = 'k';
  const vf = xq.visible({ ...s0, b: bf }, 1);
  assert.equal(vf[4], 1, 'Flying general sees opposing general on open file');
  const winQ = xq.play({ ...s0, b: bf }, 85, 4);
  assert.equal(winQ.end, '红方胜', 'Flying general capture wins immediately');

  // No wall shrinking after 5 moves in Fog
  let cur = s0;
  for (let m = 0; m < 6; m++) {
    const next = xq.moves(cur, true)[0];
    assert.ok(next);
    cur = next;
  }
  assert.equal(cur.l, 0, 'Left wall must not shrink in Xiangqi Fog');
  assert.equal(cur.r, 8, 'Right wall must not shrink in Xiangqi Fog');
  console.log('PASS: Xiangqi Fog rules, vision, cannon screen, horse leg, flying general, no shrink');
}

// --- 2. Chess Fog rules ---
{
  const s0 = ch.initial(5, 1, false, false, false, 1, null, true);
  assert.equal(s0.fog, true);
  assert.equal(s0.rights, 15);
  const vw = ch.visible(s0, 1);
  assert.equal(vw.length, 64);
  // White pawns see 1 and 2 squares ahead when empty
  assert.equal(vw[48 - 8], 1, 'a3 visible');
  assert.equal(vw[48 - 16], 1, 'a4 visible');
  assert.equal(vw[12], 0, 'Black king/pawns hidden');

  // Blocked pawn CANNOT see square directly ahead
  const bp = Array(64).fill('.');
  bp[60] = 'K'; bp[4] = 'k';
  bp[36] = 'P'; // e4
  bp[28] = 'p'; // e5 blocks P directly ahead
  bp[27] = 'n'; // d5 diagonal capture target
  const vp = ch.visible({ ...s0, b: bp }, 1);
  assert.equal(vp[28], 0, 'Blocked square directly in front of pawn must NOT be visible');
  assert.equal(vp[27], 1, 'Diagonal capture target MUST be visible');

  // En passant visibility reveals target square AND captured pawn
  const bep = Array(64).fill('.');
  bep[60] = 'K'; bep[4] = 'k';
  bep[28] = 'P'; // e5
  bep[27] = 'p'; // d5 just double-pushed
  const sep = { ...s0, b: bep, ep: 19, t: 1 }; // d6
  const vep = ch.visible(sep, 1);
  assert.equal(vep[19], 1, 'En passant destination d6 visible');
  assert.equal(vep[27], 1, 'En passant captured pawn d5 visible');

  // Castling through/out of check allowed in Fog mode
  const bcas = Array(64).fill('.');
  bcas[60] = 'K'; bcas[63] = 'R'; bcas[4] = 'k';
  bcas[5] = 'r'; // attacks f1 (through-check!)
  bcas[12] = 'r'; // attacks e1 (in-check!)
  const scas = { ...s0, b: bcas, rights: 1, t: 1 };
  assert.equal(ch.castleOK(scas, 60, 62, 1), true, 'Castling through/out of check allowed in Fog');
  const qcas = ch.play(scas, 60, 62);
  assert.ok(qcas, 'Castling executes in Fog');
  assert.equal(qcas.b[62], 'K');
  assert.equal(qcas.b[61], 'R');

  // Direct King capture wins
  const bcap = Array(64).fill('.');
  bcap[60] = 'K'; bcap[4] = 'k'; bcap[12] = 'Q';
  const qcap = ch.play({ ...s0, b: bcap, t: 1 }, 12, 4);
  assert.equal(qcap.end, '白方胜', 'Capturing Black King wins immediately in Chess Fog');

  console.log('PASS: Chess Fog rules, pawn vision, en passant, castling through check, king capture');
}

// --- 3. Server masking (Xiangqi room & Chess westRoom) ---
{
  const k1 = 'a'.repeat(32), k2 = 'b'.repeat(32), k3 = 'c'.repeat(32);
  let [r, out1] = xq.room(undefined, { key: k1, n: 5, d: 1, c: false, fog: true, seat: 0 });
  let [r2, out2] = xq.room(r, { key: k2, fog: true });
  let [, spec] = xq.room(r2, { key: k3 });
  assert.equal(out2.ready, true);
  assert.equal(out2.history, null, 'History must be null during live Fog game');
  assert.equal(spec.t, 0);
  assert.equal(spec.s.vis, '0'.repeat(90), 'Spectator vis all 0');
  assert.ok(spec.s.b.every(x => x === '.'), 'Spectator sees empty board');

  // Red (k1) makes a move into fog: black must NOT see destination 67 or an orphan origin ring at 64
  let [r3, redAfter] = xq.room(r2, { key: k1, i: 64, j: 67, k: 0 }); // Cannon moves across row 7
  assert.equal(redAfter.s.k, 1);
  assert.equal(redAfter.history, null);
  assert.ok(redAfter.s.last && redAfter.s.last[0] === 64, 'Mover keeps own last move');
  let [, blkAfter] = xq.room(r3, { key: k2 });
  assert.equal(blkAfter.s.b.includes('K'), false, 'Black cannot see Red general in fog');
  assert.equal(blkAfter.s.last, null, 'Opponent move into hidden destination masked to null');
  assert.equal(blkAfter.s.dest, -1, 'Hidden destination masked to -1');
  assert.ok(blkAfter.s.legal && Object.keys(blkAfter.s.legal).length > 0, 'Server sends legal moves for side to move');
  // Black moves hidden palace advisor (3 -> 13): Red should see null last move
  let [r3b] = xq.room(r3, { key: k2, i: 3, j: 13, k: 1 });
  let [, redAfterBlk] = xq.room(r3b, { key: k1 });
  assert.equal(redAfterBlk.s.last, null, 'Fully hidden opponent move masked to null');
  // Red moves Cannon 67 -> 64 (square 64 now holds Red cannon, so Black cannon at 19 with 0 screens cannot capture it -> hidden;
  // instead advance Red cannon to 19 to capture Black cannon — visible to Black cannon? No, it's captured! Advance Red pawn 54 -> 45, then Black pawn 27 -> 36: mutual vision!)
  let [r3c] = xq.room(r3b, { key: k1, i: 54, j: 45, k: 2 }); // Red pawn row 6 col 0 -> row 5 col 0 (still 1 away from 36)
  let [r3d] = xq.room(r3c, { key: k2, i: 27, j: 36, k: 3 }); // Black pawn row 3 col 0 -> row 4 col 0 (right in front of Red pawn 45!)
  let [, redSeesDest] = xq.room(r3d, { key: k1 });
  assert.ok(redSeesDest.s.last !== null, 'Visible destination reveals opponent last move');
  assert.deepEqual(Array.from(redSeesDest.s.last), [-1, 36], 'Origin hidden (-1), visible dest shown (36)');
  assert.equal(redSeesDest.s.dest, 36, 'Visible dest matches');

  // Game over reveals full state & history (use r3d where 4 moves were played)
  let [rEnd, redEnd] = xq.room(r3d, { key: k1, resign: true });
  assert.equal(redEnd.s.end, '黑方胜');
  assert.ok(redEnd.history && redEnd.history.seq.length === 4, 'Full history revealed on game over');
  assert.ok(redEnd.s.b.includes('k') && redEnd.s.b.includes('K'), 'Full board revealed on game over');

  // Chess westRoom masking
  let [wr, w1] = westRoom(undefined, { key: k1, n: 5, d: 1, c: false, fog: true, seat: 0 });
  let [wr2, w2] = westRoom(wr, { key: k2 });
  let [, wSpec] = westRoom(wr2, { key: k3 });
  assert.equal(w2.history, null);
  assert.equal(wSpec.s.vis, '0'.repeat(64));
  let [wr3, wAfter] = westRoom(wr2, { key: k1, i: 52, j: 36, k: 0 }); // e2-e4
  let [, wBlk] = westRoom(wr3, { key: k2 });
  assert.equal(wBlk.s.b.includes('K'), false, 'Black cannot see White king');
  assert.ok(wBlk.s.legal && wBlk.s.legal[12]?.includes(28), 'Black pawn e7-e5 legal in server map');
  let [, wEnd] = westRoom(wr3, { key: k2, resign: true });
  assert.equal(wEnd.s.end, '白方胜');
  assert.ok(wEnd.history && wEnd.history.seq.length === 1, 'Chess history revealed on game over');
  console.log('PASS: Server masking for Xiangqi room & Chess westRoom');
}

// --- 4. AI brain Fog belief search (no crash, legal move, instant king capture) ---
{
  const sx = xq.initial(5, 1, false, false, false, 1, null, true);
  const bx = vm.runInContext('buildBelief', xqBrainCtx)([sx], 1);
  xqBrainCtx.__xqBrain.onmessage({ data: { position: sx, belief: bx, level: 1 } });
  const xBest = xqBrainCtx.__lastMsg?.best;
  assert.ok(xBest && xq.play(sx, xBest.last[0], xBest.last[1]), 'Xiangqi AI returns legal Fog move');

  // Instant General capture
  const bInstantX = Array(90).fill('.');
  bInstantX[85] = 'K'; bInstantX[4] = 'k';
  const sInstantX = { ...sx, b: bInstantX, t: 1 };
  xqBrainCtx.__xqBrain.onmessage({ data: { position: sInstantX, belief: bInstantX, level: 0 } });
  assert.equal(xqBrainCtx.__lastMsg?.best?.end, '红方胜', 'Xiangqi AI instantly captures visible General');

  const sc = ch.initial(5, 1, false, false, false, 1, null, true);
  const bc = vm.runInContext('buildBelief', chCtx)([sc], 1);
  ch.onmessage({ data: { position: sc, belief: bc, level: 1 } });
  const cBest = chCtx.__lastMsg?.best;
  assert.ok(cBest && ch.play(sc, cBest.last[0], cBest.last[1]), 'Chess AI returns legal Fog move');

  // Instant King capture
  const bInstantC = Array(64).fill('.');
  bInstantC[60] = 'K'; bInstantC[4] = 'k'; bInstantC[12] = 'Q';
  const sInstantC = { ...sc, b: bInstantC, t: 1 };
  ch.onmessage({ data: { position: sInstantC, belief: bInstantC, level: 0 } });
  assert.equal(chCtx.__lastMsg?.best?.end, '白方胜', 'Chess AI instantly captures visible King');
  console.log('PASS: Xiangqi & Chess AI Fog belief search & instant capture');
}

// --- 5. Regression checks on Push / Collapse / Bomb ---
{
  const push = xq.initial(1, 1, false, false, false, 1, null, false);
  const pq = xq.moves(push, true)[0];
  assert.equal(pq.l, 1, 'Push mode still shrinks wall on interval');

  const col = xq.initial(1, 1, true, false, false, 1, null, false);
  const cq = xq.moves(col, true)[0];
  assert.equal(cq.l, 1, 'Collapse mode still collapses wall on interval');

  const bomb = xq.initial(1, 1, false, true, false, 42, { size: 3 }, false);
  assert.equal(bomb.bomb, true);
  assert.ok(Array.isArray(bomb.targets) && bomb.targets.length > 0, 'Bomb mode has targets');
  const bq = xq.moves(bomb, true)[0];
  assert.ok(Array.isArray(bq.hit), 'Bomb mode resolves blast hits');

  // Ensure AI still works in Bomb & Push modes (since we changed !s.classic -> !s.bomb)
  xqBrainCtx.__xqBrain.onmessage({ data: { position: bomb, level: 0 } });
  assert.ok(xqBrainCtx.__lastMsg?.best, 'Xiangqi AI works in Bomb mode');
  xqBrainCtx.__xqBrain.onmessage({ data: { position: push, level: 0 } });
  assert.ok(xqBrainCtx.__lastMsg?.best, 'Xiangqi AI works in Push mode');
  console.log('PASS: Regression checks for Push, Collapse, Bomb & AI');
}
