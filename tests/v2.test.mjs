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

// 0. Syntax checks
new vm.Script(extractScript(xqHtml), { filename: 'xiangqi.script.js' });
new vm.Script(extractScript(chHtml), { filename: 'chess.script.js' });
new vm.Script(extractBrain(xqHtml), { filename: 'xiangqi.brain.js' });
new vm.Script(extractBrain(chHtml), { filename: 'chess.brain.js' });
console.log('PASS: syntax checks for v2 client scripts & AI brains');

// Load server-core with controllable clock
let fakeNow = 1_700_000_000_000;
const FakeDate = class extends Date {
  static now() { return fakeNow; }
};
const serverCtx = vm.createContext({ Math, Number, Array, Uint8Array, Object, Map, Set, Date: FakeDate, JSON, Error, String, Boolean });
vm.runInContext(
  core + '\nthis.__xq = { start, side, can, danger, play, moves, finish, initial, visible, maskState, room };',
  serverCtx
);
const xq = serverCtx.__xq;
const westRoom = vm.runInContext('westRoom', serverCtx);

// Load Chess brain & rules
const chCtx = vm.createContext({
  Math, Number, Array, Uint8Array, Object, Map, Set, Date: FakeDate, JSON, Error, String, Boolean,
  performance: { now: () => fakeNow },
  postMessage: (m) => { chCtx.__lastMsg = m; },
  self: {},
});
vm.runInContext(extractBrain(chHtml) + '\nthis.__ch = { start, side, can, danger, play, moves, finish, initial, visible, castleOK, onmessage };', chCtx);
const ch = chCtx.__ch;

// Load Xiangqi brain
const xqBrainCtx = vm.createContext({
  Math, Number, Array, Uint8Array, Object, Map, Set, Date: FakeDate, JSON, Error, String, Boolean,
  performance: { now: () => fakeNow },
  postMessage: (m) => { xqBrainCtx.__lastMsg = m; },
  self: {},
});
vm.runInContext(extractBrain(xqHtml) + '\nthis.__xqBrain = { onmessage, play, initial };', xqBrainCtx);

// --- 1. Standard Xiangqi ---
{
  const s0 = xq.initial(5, 1, false, false, true, 1, null, false, true);
  assert.equal(s0.standard, true);
  assert.equal(s0.classic, true);
  assert.equal(s0.freedom, 0);
  assert.equal(s0.flying, true);
  assert.equal(s0.stale, false);
  assert.equal(s0.show, true);

  // Facing generals disallowed
  const bf = Array(90).fill('.');
  bf[85] = 'K'; bf[4] = 'k'; bf[49] = 'R';
  assert.equal(xq.play({ ...s0, b: bf, t: 1 }, 49, 48), undefined, 'Moving blocking rook exposes facing generals -> illegal');
  assert.equal(xq.play({ ...s0, b: bf, t: 1 }, 85, 76)?.b[76], 'K', 'King moving off file is legal');

  // Cannot ignore check
  const bc = Array(90).fill('.');
  bc[85] = 'K'; bc[4] = 'k'; bc[40] = 'r'; bc[81] = 'R';
  assert.equal(xq.play({ ...s0, b: bc, t: 1 }, 81, 72), undefined, 'Cannot ignore check in Standard Xiangqi');
  assert.ok(xq.play({ ...s0, b: bc, t: 1 }, 85, 84), 'Sidestepping check is legal');

  // No wall shrinking after 6 moves
  let cur = s0;
  for (let m = 0; m < 6; m++) { cur = xq.moves(cur, true)[0]; assert.ok(cur); }
  assert.equal(cur.l, 0); assert.equal(cur.r, 8);

  // Direct King capture blocked in Standard Xiangqi
  const bcap = Array(90).fill('.');
  bcap[85] = 'K'; bcap[4] = 'k';
  assert.equal(xq.play({ ...s0, b: bcap, t: 1 }, 85, 4), undefined, 'Direct King capture blocked in Standard Xiangqi');

  // AI returns legal Standard move
  xqBrainCtx.__xqBrain.onmessage({ data: { position: s0, level: 0 } });
  const xBest = xqBrainCtx.__lastMsg?.best;
  assert.ok(xBest && xq.play(s0, xBest.last[0], xBest.last[1]), 'Xiangqi AI returns legal Standard move');

  // Stalemate loses in Xiangqi
  const bs = Array(90).fill('.');
  bs[85] = 'K'; bs[4] = 'k'; bs[83] = 'r'; bs[86] = 'r'; bs[76] = 'r';
  // wait checkmate vs stalemate: K at 85 attacked by r at 76/86 -> let's construct stalemate at corner 84 (row 9 col 3)
  const bst = Array(90).fill('.');
  bst[84] = 'K'; bst[5] = 'k'; bst[74] = 'r'; bst[76] = 'r'; bst[66] = 'r';
  // r@74 covers row 8 (75), r@66 covers col 3 (75,84? no col 3 is 84,66 is row 7 col 3 -> checks!)
  // Simpler: r at 72 covers row 8 (75, 76), r at 4? No, use r at 5 (col 5?) — use K at 84, r at 74 (row 8), r at 86 (wait that's check). Put k at 3 (file 3) and r at 74 (row 8) -> moving to 85 is attacked by r@68? No, r@67 covers file 4 (85)!
  const bst2 = Array(90).fill('.');
  bst2[84] = 'K'; bst2[5] = 'k'; bst2[74] = 'r'; bst2[67] = 'r'; // col 4 is 67,85; col 3 is 84; row 8 is 74,75
  const sSt = { ...s0, b: bst2, t: 1 };
  assert.equal(xq.danger(sSt, 1), false, 'Not in check');
  assert.equal(xq.moves(sSt, true).length, 0, 'No legal moves');
  assert.equal(xq.finish({ ...sSt }).end, '黑方胜', 'Stalemate loses in Standard Xiangqi');

  console.log('PASS: Standard Xiangqi rules, check evasion, facing generals, stalemate, no shrink, AI');
}

// --- 2. Standard Chess ---
{
  const s0 = ch.initial(5, 1, false, false, true, 1, null, false, true);
  assert.equal(s0.standard, true);
  assert.equal(s0.classic, true);
  assert.equal(s0.stale, true);

  // Castling blocked through check
  const bcas = Array(64).fill('.');
  bcas[60] = 'K'; bcas[63] = 'R'; bcas[4] = 'k'; bcas[5] = 'r';
  assert.equal(ch.castleOK({ ...s0, b: bcas, rights: 1, t: 1 }, 60, 62, 1), false, 'Castling through check forbidden in Standard Chess');

  // Cannot leave king in check
  const bpin = Array(64).fill('.');
  bpin[60] = 'K'; bpin[4] = 'k'; bpin[12] = 'r'; bpin[52] = 'R';
  assert.equal(ch.play({ ...s0, b: bpin, t: 1 }, 52, 51), undefined, 'Pinned rook cannot leave king in check');
  assert.ok(ch.play({ ...s0, b: bpin, t: 1 }, 52, 12), 'Capturing pinning rook is legal');

  // Stalemate draws in Standard Chess
  const bst = Array(64).fill('.');
  bst[0] = 'k'; bst[10] = 'Q'; bst[17] = 'K';
  const sSt = { ...s0, b: bst, t: -1 };
  assert.equal(ch.danger(sSt, -1), false);
  assert.equal(ch.moves(sSt, true).length, 0);
  assert.equal(ch.finish({ ...sSt }).end, '和棋', 'Stalemate draws in Standard Chess');

  // No wall shrinking after 6 moves
  let cur = s0;
  for (let m = 0; m < 6; m++) { cur = ch.moves(cur, true)[0]; assert.ok(cur); }
  assert.equal(cur.l, 0); assert.equal(cur.r, 7);

  // AI returns legal Standard move
  ch.onmessage({ data: { position: s0, level: 0 } });
  const cBest = chCtx.__lastMsg?.best;
  assert.ok(cBest && ch.play(s0, cBest.last[0], cBest.last[1]), 'Chess AI returns legal Standard move');

  console.log('PASS: Standard Chess rules, castling, pins, stalemate draw, no shrink, AI');
}

// --- 3. Multiplayer Takeback (Xiangqi & Chess, Standard & Fog) ---
{
  const k1 = 'a'.repeat(32), k2 = 'b'.repeat(32);
  let [r] = xq.room(undefined, { key: k1, n: 5, d: 1, c: false, standard: true, seat: 0 });
  [r] = xq.room(r, { key: k2 });
  // Move 1: Red pawn 58 -> 49
  [r] = xq.room(r, { key: k1, i: 58, j: 49, k: 0 });
  assert.equal(r.s.k, 1);

  // Ask & cancel
  let outAsk;
  [r, outAsk] = xq.room(r, { key: k1, undo: 'ask' });
  assert.equal(outAsk.undoReq.by, 1);
  assert.equal(outAsk.undoReq.count, 1);
  let outCancel;
  [r, outCancel] = xq.room(r, { key: k1, undo: 'cancel' });
  assert.equal(outCancel.undoReq, null);

  // Ask & reject
  [r] = xq.room(r, { key: k1, undo: 'ask' });
  let outRej;
  [r, outRej] = xq.room(r, { key: k2, undo: 'reject' });
  assert.equal(outRej.undoReq, null);
  assert.equal(outRej.undoNote.type, 'rejected');
  assert.equal(r.s.k, 1);

  // Ask & accept (1 ply rewind since it's Black's turn)
  [r] = xq.room(r, { key: k1, undo: 'ask' });
  let outAcc;
  [r, outAcc] = xq.room(r, { key: k2, undo: 'accept' });
  assert.equal(outAcc.s.k, 0);
  assert.equal(outAcc.s.b[58], 'P');
  assert.equal(outAcc.history.seq.length, 0);
  assert.equal(outAcc.undoNote.type, 'accepted');

  // Red moves, Black moves, then Red asks on Red's own turn -> 2 ply rewind
  [r] = xq.room(r, { key: k1, i: 58, j: 49, k: 0 });
  [r] = xq.room(r, { key: k2, i: 31, j: 40, k: 1 });
  assert.equal(r.s.k, 2);
  [r, outAsk] = xq.room(r, { key: k1, undo: 'ask' });
  assert.equal(outAsk.undoReq.count, 2);
  [r, outAcc] = xq.room(r, { key: k2, undo: 'accept' });
  assert.equal(outAcc.s.k, 0);
  assert.equal(outAcc.history.seq.length, 0);

  // Fog mode takeback works cleanly without leaking history before game end
  let [fr] = westRoom(undefined, { key: k1, n: 5, d: 1, c: false, fog: true, seat: 0 });
  [fr] = westRoom(fr, { key: k2 });
  [fr] = westRoom(fr, { key: k1, i: 52, j: 36, k: 0 });
  [fr] = westRoom(fr, { key: k1, undo: 'ask' });
  let fAcc;
  [fr, fAcc] = westRoom(fr, { key: k2, undo: 'accept' });
  assert.equal(fAcc.s.k, 0);
  assert.equal(fAcc.history, null, 'Fog takeback keeps history masked');

  console.log('PASS: Multiplayer takeback ask/cancel/reject/accept (1-ply & 2-ply, Standard & Fog)');
}

// --- 4. Authoritative Time Control ---
{
  const k1 = 'a'.repeat(32), k2 = 'b'.repeat(32);
  fakeNow = 1_700_000_000_000;
  let [r, o1] = xq.room(undefined, { key: k1, n: 5, d: 1, c: false, standard: true, time: 180, inc: 3, seat: 0 });
  assert.equal(o1.clock.base, 180_000);
  assert.equal(o1.clock.since, 0, 'Clock waits for both players');

  let o2;
  [r, o2] = xq.room(r, { key: k2 });
  assert.equal(o2.clock.since, fakeNow, 'Clock starts when Black joins');

  // Red thinks 10s and moves -> Red should have 180 - 10 + 3 = 173s
  fakeNow += 10_000;
  let o3;
  [r, o3] = xq.room(r, { key: k1, i: 58, j: 49, k: 0 });
  assert.equal(o3.clock.ms[0], 173_000);
  assert.equal(o3.clock.ms[1], 180_000);

  // Takeback preserves deducted time on active side (Black thinks 5s then accepts Red's takeback)
  fakeNow += 5_000;
  [r] = xq.room(r, { key: k1, undo: 'ask' });
  let oUndo;
  [r, oUndo] = xq.room(r, { key: k2, undo: 'accept' });
  assert.equal(oUndo.s.k, 0);
  assert.equal(oUndo.clock.ms[1], 175_000);
  assert.equal(oUndo.clock.ms[0], 173_000);

  // Red runs out of time -> timeout loss preserved by finish()
  fakeNow += 174_000;
  let oTimeout;
  [r, oTimeout] = xq.room(r, { key: k2 });
  assert.equal(oTimeout.s.timeout, 1);
  assert.equal(oTimeout.s.end, '黑方胜');
  assert.equal(xq.finish({ ...oTimeout.s }).end, '黑方胜', 'finish() preserves timeout end');
  assert.equal(oTimeout.clock.ms[0], 0);

  console.log('PASS: Authoritative time control, Fischer increment, takeback time, and timeout');
}
