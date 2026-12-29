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
vm.runInContext(core + '\nthis.__xq = { start, side, can, play, initial, visible, getChecks, maskState, room };', ctx);
const xq = ctx.__xq;
const westRoom = vm.runInContext('westRoom', ctx);

// 1. Xiangqi fogCheck = 0 / 1 (Heartbeat) / 2 (Attacker) / 3 (Attack line)
{
  const sBase = xq.initial(5, 1, false, false, false, 1, null, true, false, 0);
  assert.equal(sBase.fogCheck, 0);
  const sDef = xq.initial(5, 1, false, false, false, 1, null, true, false);
  assert.equal(sDef.fogCheck, 1, 'Default fogCheck should be 1 (Heartbeat)');

  const b = Array(90).fill('.');
  b[85] = 'K'; b[4] = 'k';
  b[49] = 'p'; // Cannon screen at row 5 col 4
  b[22] = 'c'; // Cannon at 22 attacking K at 85 over screen 49
  const s0 = { ...sBase, b, t: 1, fogCheck: 0 };
  const s1 = { ...s0, fogCheck: 1 };
  const s2 = { ...s0, fogCheck: 2 };
  const s3 = { ...s0, fogCheck: 3 };

  const v0 = xq.visible(s0, 1);
  assert.equal(v0[22], 0, 'fogCheck=0 keeps cannon attacker hidden');
  assert.equal(xq.maskState(s0, 1).checks.length, 0, 'fogCheck=0 sends no checks');

  const v1 = xq.visible(s1, 1);
  assert.equal(v1[22], 0, 'fogCheck=1 (Heartbeat) keeps cannon attacker hidden');
  assert.equal(v1[49], 0, 'fogCheck=1 (Heartbeat) keeps screen hidden');
  const m1 = xq.maskState(s1, 1);
  assert.equal(m1.checks.length, 1, 'fogCheck=1 sends heartbeat alert');
  assert.equal(m1.checks[0].to, 85, 'fogCheck=1 sends own king square');
  assert.equal(m1.checks[0].from, undefined, 'fogCheck=1 NEVER leaks attacker square');
  assert.equal(m1.checks[0].path, undefined, 'fogCheck=1 NEVER leaks attack path');

  const v2 = xq.visible(s2, 1);
  assert.equal(v2[22], 1, 'fogCheck=2 reveals cannon attacker square');
  assert.equal(v2[49], 0, 'fogCheck=2 does not reveal screen on attack line');
  const m2 = xq.maskState(s2, 1);
  assert.equal(m2.checks[0].from, 22);
  assert.equal(m2.checks[0].path, undefined, 'fogCheck=2 does not send attack path');

  const v3 = xq.visible(s3, 1);
  assert.equal(v3[22], 1, 'fogCheck=3 reveals cannon attacker square');
  assert.equal(v3[49], 1, 'fogCheck=3 reveals screen along attack line');
  assert.equal(v3[31], 1, 'fogCheck=3 reveals intermediate square 31');
  assert.equal(v3[58], 1, 'fogCheck=3 reveals intermediate square 58');
  const m3 = xq.maskState(s3, 1);
  assert.equal(m3.checks.length, 1, 'maskState sends checks array');
  assert.equal(m3.checks[0].from, 22);
  assert.equal(m3.checks[0].to, 85);
  assert.ok(m3.checks[0].path.includes(49));
  console.log('PASS: Xiangqi fogCheck 0/1/2/3 & Heartbeat zero-leak privacy');
}

// 2. Chess fogCheck = 0 / 1 / 2 / 3 (Bishop ray)
{
  const chCtx = vm.createContext({
    Math, Number, Array, Uint8Array, Object, Map, Set, Date, JSON, Error, String, Boolean,
    performance: { now: () => Date.now() }, postMessage: (m) => { chCtx.__last = m; }, self: {},
  });
  vm.runInContext(extractBrain(chHtml) + '\nthis.__ch = { start, side, can, play, initial, visible, getChecks, onmessage };', chCtx);
  const ch = chCtx.__ch;
  const b = Array(64).fill('.');
  b[60] = 'K'; b[4] = 'k';
  b[33] = 'b'; // b4 attacks e1 (60) through 42 (c3), 51 (d2)
  const s0 = { ...ch.initial(5, 1, false, false, false, 1, null, true, false, 0), b, t: 1 };
  const s1 = { ...s0, fogCheck: 1 };
  const s2 = { ...s0, fogCheck: 2 };
  const s3 = { ...s0, fogCheck: 3 };
  assert.equal(ch.visible(s0, 1)[33], 0, 'fogCheck=0 hides checking bishop');
  assert.equal(ch.visible(s1, 1)[33], 0, 'fogCheck=1 (Heartbeat) hides checking bishop');
  assert.equal(ch.visible(s1, 1)[42], 0, 'fogCheck=1 (Heartbeat) hides ray');
  assert.equal(ch.visible(s2, 1)[33], 1, 'fogCheck=2 reveals checking bishop');
  assert.equal(ch.visible(s2, 1)[42], 0, 'fogCheck=2 does not reveal ray');
  assert.equal(ch.visible(s3, 1)[33], 1, 'fogCheck=3 reveals checking bishop');
  assert.equal(ch.visible(s3, 1)[42], 1, 'fogCheck=3 reveals ray square c3');
  assert.equal(ch.visible(s3, 1)[51], 1, 'fogCheck=3 reveals ray square d2');

  // Verify trained Fog AI runs cleanly with belief
  const sStart = ch.initial(5, 1, false, false, false, 1, null, true, false, 1);
  ch.onmessage({ data: { position: sStart, belief: sStart.b.slice(), level: 1 } });
  assert.ok(chCtx.__last?.best && ch.play(sStart, chCtx.__last.best.last[0], chCtx.__last.best.last[1]), 'Trained Chess Fog AI returns legal move');
  console.log('PASS: Chess fogCheck 0/1/2/3 & trained Fog AI');
}

// 3. Server room creation accepts fogCheck 0/1/2/3
{
  const k1 = 'a'.repeat(32), k2 = 'b'.repeat(32);
  let [r] = westRoom(undefined, { key: k1, n: 5, d: 1, c: false, fog: true, fogCheck: 1, seat: 0 });
  let [, out] = westRoom(r, { key: k2 });
  assert.equal(out.s.fogCheck, 1);
  assert.ok(Array.isArray(out.s.checks));
  let [r3] = westRoom(undefined, { key: k1, n: 5, d: 1, c: false, fog: true, fogCheck: 3, seat: 0 });
  let [, out3] = westRoom(r3, { key: k2 });
  assert.equal(out3.s.fogCheck, 3);
  console.log('PASS: Server room fogCheck 0/1/2/3 wiring');
}

// 4. HTML sanity: brandHome always visible, no <small> subtitles in #stylePick, homeGamesBtn present,
//    #fogCheckRow inside #advanced, chromatic dualFogView, and side-by-side 同时显示 in live & replay
{
  for (const [name, html] of [['xiangqi', xqHtml], ['chess', chHtml]]) {
    assert.ok(html.includes('id="brandHome"'), `${name} has #brandHome`);
    assert.ok(html.includes('id="homeGamesBtn"'), `${name} has #homeGamesBtn`);
    assert.ok(html.includes('id="liveFogPick"'), `${name} has #liveFogPick`);
    assert.ok(html.includes('id="fogCheckPick"'), `${name} has #fogCheckPick`);
    assert.ok(html.includes('id="visionTint"'), `${name} has #visionTint`);

    const advIdx = html.indexOf('id="advanced"');
    const fcrIdx = html.indexOf('id="fogCheckRow"');
    assert.ok(advIdx > 0 && fcrIdx > advIdx, `${name} #fogCheckRow sits inside #advanced`);
    assert.ok(html.includes("$('fogCheckRow').hidden=!(custom&&kind===4)"), `${name} gates #fogCheckRow to custom+fog`);
    assert.ok(html.includes('custom?choice.fogCheckPick:1'), `${name} forces default fogCheck=1 (Heartbeat) for preset fog`);
    const fcpIdx = html.indexOf('id="fogCheckPick"');
    const fcpHtml = html.slice(fcpIdx, html.indexOf('</div>', fcpIdx));
    for (const lbl of ['不提示', '杀气心跳', '攻击源', '攻击线路']) {
      assert.ok(fcpHtml.includes(lbl), `${name} #fogCheckPick has ${lbl}`);
    }

    assert.ok(html.includes('#f5be58') && html.includes('#f5c469'), `${name} dualFogView uses warm gold`);
    assert.ok(html.includes('#4da6ff') && html.includes('#5cb0ff'), `${name} dualFogView uses cool sky-blue`);

    for (const idName of ['splitBoards', 'splitA', 'splitB', 'reviewSplit', 'reviewSplitA', 'reviewSplitB', 'reviewFogLegend']) {
      assert.ok(html.includes(`id="${idName}"`), `${name} has #${idName}`);
    }
    assert.ok(html.includes('id="splitB" class="turned"'), `${name} #splitB faces Black`);
    assert.ok(html.includes('id="reviewSplitB" class="turned"'), `${name} #reviewSplitB faces Black`);
    assert.ok(html.includes('id="reviewEnd"') && html.includes("$('reviewEnd').onclick=()=>{if(book)openReview(book)}"), `${name} has post-game #reviewEnd button`);
    assert.ok(html.includes("if($('reviewEnd')){$('reviewEnd').hidden=!s.end||!book;"), `${name} toggles #reviewEnd in result20`);
    const exStart = html.indexOf('function explore20(){');
    const exBody = html.slice(exStart, html.indexOf('function result20(){', exStart));
    assert.equal(exBody.includes('fog:false'), false, `${name} explore20 preserves Fog mode instead of forcing fog:false`);
    assert.ok(exBody.includes('timeout:0') && exBody.includes('clearInterval(clockTimer)') && exBody.includes('clock=null'), `${name} explore20 clears timeout and stops clock timer`);
    assert.ok(html.includes('main.splitFog #board,#viewer.splitMode #reviewBoard{display:none!important}'), `${name} hides single SVG board in split mode`);
    assert.ok(html.includes("B.toggleAttribute('hidden',splitFog)"), `${name} uses toggleAttribute for SVG #board`);
    assert.ok(html.includes("$('reviewBoard').toggleAttribute('hidden',rSplit)"), `${name} uses toggleAttribute for SVG #reviewBoard`);
    const lfStart = html.indexOf('id="liveFogPick"');
    assert.ok(html.slice(lfStart, html.indexOf('</div>', lfStart)).includes('同时显示'), `${name} #liveFogPick has 同时显示`);
    const rfStart = html.indexOf('id="reviewFog"');
    assert.ok(html.slice(rfStart, html.indexOf('</div>', rfStart)).includes('同时显示'), `${name} #reviewFog has 同时显示`);

    const sp = html.slice(html.indexOf('id="stylePick"'), html.indexOf('</div>', html.indexOf('id="stylePick"')));
    assert.equal(sp.includes('<small>'), false, `${name} #stylePick has no decorative <small> subtitles`);
  }
  console.log('PASS: HTML structure, chromatic Global View, custom-only fogCheck & side-by-side checks');
}
