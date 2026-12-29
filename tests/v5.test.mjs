import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = process.cwd();
const xqHtml = fs.readFileSync(path.join(root, 'src', 'xiangqi.html'), 'utf8');
const chHtml = fs.readFileSync(path.join(root, 'src', 'chess.html'), 'utf8');

function extractScript(doc) {
  return doc.slice(doc.indexOf('<script>') + 8, doc.lastIndexOf('</script>'));
}

new vm.Script(extractScript(xqHtml), { filename: 'xq.v5.script.js' });
new vm.Script(extractScript(chHtml), { filename: 'ch.v5.script.js' });

// 1. Markup & copy cleanup checks
for (const [name, html] of [['xiangqi', xqHtml], ['chess', chHtml]]) {
  assert.ok(html.includes('id="rulesTabs"'), `${name} has #rulesTabs`);
  assert.ok(html.includes('id="rulesStage"'), `${name} has #rulesStage`);
  assert.ok(html.includes('id="roomIntro"'), `${name} has #roomIntro`);
  assert.ok(html.includes('id="riSkip"'), `${name} has #riSkip`);
  assert.ok(html.includes('id="riGo"'), `${name} has #riGo`);
  assert.ok(html.includes('id="riStage"'), `${name} has #riStage`);
  assert.ok(html.includes('function mountLiveDemo('), `${name} has mountLiveDemo`);
  assert.ok(html.includes('function openRules('), `${name} has openRules`);
  assert.ok(html.includes('function openRoomIntro('), `${name} has openRoomIntro`);
  assert.ok(html.includes("sessionStorage.setItem('intro-'+id,'1')"), `${name} marks host intro seen`);
  const rStart = html.indexOf('<dialog id="rules">');
  const rulesHtml = html.slice(rStart, html.indexOf('</dialog>', rStart) + 9);
  assert.equal(rulesHtml.includes('历史平衡测试'), false, `${name} #rules removed 历史平衡测试 dump`);
  assert.equal(rulesHtml.includes('迷雾将军提示模拟数据'), false, `${name} #rules removed simulation table dump`);
  assert.equal(html.includes('自定义规则机制'), false, `${name} removed PRD customHead`);
  assert.equal(html.includes("$('hint').insertAdjacentHTML('afterbegin',demo(kind))"), false, `${name} removed fake 2-row SVG from #hint`);
  assert.ok(html.includes('id="hintDemoBtn"'), `${name} has inline Demo › link in #hint`);
}
console.log('PASS: v5 markup, cleanup, and intro trigger checks');

// 2. Verify demoScenarios() uses real initial()+play() full boards for all 5 modes in both games
for (const [name, html, N, minPieces] of [['xiangqi', xqHtml, 90, 28], ['chess', chHtml, 64, 28]]) {
  const js = extractScript(html);
  const bi = js.indexOf('const brain="');
  let k = bi + 'const brain="'.length;
  while (k < js.length) { if (js[k] === '\\') { k += 2; continue; } if (js[k] === '"') break; k++; }
  const brain = JSON.parse(js.slice(bi + 'const brain='.length, k + 1));
  const dStart = js.indexOf('function demoScenarios(');
  const dEnd = js.indexOf('function pfxHtml(');
  assert.ok(dStart > 0 && dEnd > dStart, `${name} demoScenarios extracted`);
  const fnCode = js.slice(dStart, dEnd);
  const ctx = vm.createContext({ Math, Number, Array, Uint8Array, Object, Map, Set, bi: (a) => a });
  vm.runInContext(brain + '\n' + fnCode + '\nthis.api = { demoScenarios, danger, getChecks, visible };', ctx);
  for (let mode = 0; mode < 5; mode++) {
    for (const dir of [1, -1]) {
      const steps = ctx.api.demoScenarios(mode, { dir, fogCheck: 1 });
      assert.equal(steps.length, 3, `${name} mode ${mode} dir=${dir} has 3 steps`);
      for (let i = 0; i < 3; i++) {
        assert.equal(steps[i].s.b.length, N, `${name} mode ${mode} step ${i} board len=${N}`);
        const count = steps[i].s.b.filter((p) => p !== '.').length;
        assert.ok(count >= minPieces - 2, `${name} mode ${mode} step ${i} has real full army (${count} pieces)`);
        assert.ok(steps[i].label && steps[i].label.length > 0, `${name} mode ${mode} step ${i} has label`);
      }
      if (mode === 0) assert.equal(ctx.api.danger(steps[1].s, steps[1].s.t), true, `${name} Standard step 1 is real check`);
      if (mode === 1) {
        assert.ok(steps[2].s.l !== steps[1].s.l || steps[2].s.r !== steps[1].s.r, `${name} Push dir=${dir} step 2 actually shrinks`);
        const lost = steps[1].s.b.filter((p) => p !== '.').length - steps[2].s.b.filter((p) => p !== '.').length;
        assert.ok(lost >= 2, `${name} Push dir=${dir} pushes >=2 pieces off (lost=${lost})`);
      }
      if (mode === 2) {
        assert.ok(steps[2].s.l !== steps[1].s.l || steps[2].s.r !== steps[1].s.r, `${name} Collapse dir=${dir} step 2 actually shrinks`);
        const lost = steps[1].s.b.filter((p) => p !== '.').length - steps[2].s.b.filter((p) => p !== '.').length;
        assert.ok(lost >= 4, `${name} Collapse dir=${dir} drops >=4 pieces (lost=${lost})`);
      }
      if (mode === 3) assert.ok(steps[2].s.hit && steps[2].s.hit.length > 0, `${name} Bomb step 2 actually hits targets`);
      if (mode === 4) {
        const chks = ctx.api.getChecks(steps[2].s, 1);
        assert.ok(chks.length > 0, `${name} Fog Heartbeat step 2 is real check`);
        const vis = ctx.api.visible(steps[2].s, 1);
        assert.equal(vis[chks[0].from], 0, `${name} Fog Heartbeat keeps attacker hidden`);
      }
    }
    if (mode === 4) {
      for (const fc of [0, 1, 2, 3]) {
        const st = ctx.api.demoScenarios(4, { fogCheck: fc });
        assert.equal(st.length, 3, `${name} Fog fc=${fc} has 3 steps`);
      }
    }
  }
  assert.ok(html.includes('fitBoard(svg,q)'), `${name} demo uses real fitBoard`);
  assert.ok(html.includes("cubic-bezier(.32,.84,.28,1)"), `${name} demo uses smooth monotonic push curve`);
  assert.ok(html.includes('renderedIdx!==prevIdx'), `${name} demo skips redundant DOM rebuild before push`);
  assert.ok(html.includes('opacity:.14'), `${name} demo crossfades loop reset`);
  assert.ok(html.includes('.liveDemo.hero{'), `${name} has hero demo sizing CSS`);
  assert.ok(html.includes('fxDrop'), `${name} has chute-drop elimination cue`);
  assert.ok(html.includes('推板前移，挤出即出局'), `${name} has clear Push step 3 label`);
  assert.ok(html.includes('function mountHeroArena('), `${name} has mountHeroArena live Master AI match`);
  assert.ok(html.includes('level:2,history:histKeys'), `${name} hero arena runs Master AI level 2`);
  assert.ok(html.includes('initial(3,dir,false,false,false,1,null,false,false)'), `${name} hero arena uses faster 3-move Squeeze`);
  assert.ok(html.includes('demoTap') && html.includes('canTap') && html.includes('svg.onclick='), `${name} has interactive 1-move tap-to-trigger rules board`);
  assert.ok(html.includes('function maybeJitTip(') && html.includes("'jit-squeeze'") && html.includes("'jit-fog-hb'"), `${name} has one-time JIT first-hazard tips`);
  assert.ok((html.split("mover.setAttribute('transform','translate('+X(b)+' '+Y(b)+')')").length - 1) >= 3, `${name} commits mover transform before hazard phase in demo, arena, and replay`);
  assert.ok(html.includes('function demoFloor(') && html.includes('slab17'), `${name} demo uses real slab17 collapse animation`);
  assert.ok(html.includes('function ensureReviewLayers(') && html.includes('function revPush(') && html.includes('function revFall(') && html.includes('function revExplode('), `${name} has real persistent-layer animated replay board`);
}
console.log('PASS: demoScenarios() full-board real play() sequences verified for all 5 modes x 2 games');

// 3. Chess is flat-only (no 3D/realistic mode switcher or solidShape)
assert.equal(chHtml.includes('id="styles"'), false, 'chess removed #styles switcher');
assert.equal(chHtml.includes('class="solidShape"'), false, 'chess removed solidShape 3D duplicate');
assert.equal(chHtml.includes('west.visual'), false, 'chess removed west.visual toggle');
assert.ok(chHtml.includes("document.body.classList.add('flatView')"), 'chess enforces flatView');
console.log('PASS: chess flat-only piece mode verified');
