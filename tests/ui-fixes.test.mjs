import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = process.cwd();
const xq = fs.readFileSync(path.join(root, 'src', 'xiangqi.html'), 'utf8');
const ch = fs.readFileSync(path.join(root, 'src', 'chess.html'), 'utf8');
const worker = fs.readFileSync(path.join(root, 'src', 'worker-tail.mjs'), 'utf8');
const lanTail = fs.readFileSync(path.join(root, 'src', 'lan-tail.js'), 'utf8');
const mainDist = fs.readFileSync(path.join(root, 'dist', 'main.mjs'), 'utf8');

function extractScript(doc) {
  return doc.slice(doc.indexOf('<script>') + 8, doc.lastIndexOf('</script>'));
}

// 1. Both HTML files have valid JS syntax, 1 <style> block, semantic <h1>, favicon & SEO metadata
for (const [name, doc] of [['xiangqi', xq], ['chess', ch]]) {
  new vm.Script(extractScript(doc), { filename: `${name}.script.js` });

  const styleCount = (doc.match(/<style>/g) || []).length;
  assert.equal(styleCount, 1, `${name} should have exactly 1 consolidated <style> block, got ${styleCount}`);

  assert.ok(/<h1 class="brand">/.test(doc), `${name} should have semantic <h1 class="brand">`);
  assert.equal((doc.match(/<h1\b/g) || []).length, 1, `${name} should have exactly 1 <h1>`);

  assert.ok(doc.includes('<link rel="icon" type="image/svg+xml" href="/favicon.svg">'), `${name} has favicon link`);
  assert.ok(doc.includes('<meta name="description"'), `${name} has meta description`);
  assert.ok(doc.includes('<link rel="canonical"'), `${name} has canonical link`);
  assert.ok(doc.includes('property="og:title"'), `${name} has og:title`);
  assert.ok(doc.includes('property="og:description"'), `${name} has og:description`);
  assert.ok(doc.includes('property="og:type"'), `${name} has og:type`);
  assert.ok(doc.includes('property="og:url"'), `${name} has og:url`);
  assert.ok(doc.includes('name="twitter:card"'), `${name} has twitter:card`);

  // Settings layout & modal fixes
  assert.ok(doc.includes('class="settingsBody"'), `${name} has .settingsBody wrapper`);
  assert.ok(doc.includes('#settings:modal'), `${name} styles #settings:modal`);
  assert.ok(!doc.includes('padding-bottom:0!important'), `${name} removed padding-bottom:0!important hack`);
  assert.ok(doc.includes('#timePick{display:grid;grid-auto-flow:row;grid-template-columns:repeat(3,minmax(0,1fr))'), `${name} #timePick uses 3-column grid`);
  assert.ok(!doc.includes('#rules button{width:100%}'), `${name} removed broad #rules button width:100% rule`);
  assert.ok(doc.includes('#rules .dialogTop h2{'), `${name} styles #rules .dialogTop h2`);
  assert.ok(doc.includes('#rules .dialogTop button{flex:none;width:44px;height:44px'), `${name} fixes #rules close button size`);
  assert.ok(doc.includes('dialog:not([open])::backdrop'), `${name} clears backdrop when dialog closes`);

  // Exclusive dialog manager & overflow fix
  assert.ok(doc.includes('function openDialog('), `${name} has openDialog`);
  assert.ok(doc.includes('e.stopPropagation();let yes=nav.classList.toggle(\'expanded\')'), `${name} overflow stops propagation`);
  assert.ok(doc.includes("nav.addEventListener('click'"), `${name} closes overflow menu after item click`);

  // Illegal move deselects cleanly
  assert.ok(doc.includes('const flashBad=from=>'), `${name} has flashBad helper`);
  assert.ok(doc.includes('sel=-1;draw();fx(\'bad\')'), `${name} deselects on illegal move`);

  // Flip board
  assert.ok(doc.includes('manualFlip=false'), `${name} defines manualFlip`);
  assert.ok(doc.includes("'flip17'"), `${name} adds #flip17 button`);
  assert.ok(doc.includes("bi('翻转棋盘','Flip board')"), `${name} localizes flip button`);

  // Copy button a11y
  assert.ok(doc.includes('copied17=true'), `${name} tracks copied17 state`);
  assert.ok(doc.includes("copied17?bi('已复制','Copied')"), `${name} keeps aria-label when copied`);

  // Brand & AI labels
  assert.ok(doc.includes('挤压象棋|Squeeze Xiangqi'), `${name} unifies Squeeze Xiangqi brand`);
  assert.ok(!doc.includes('挤压象棋|Squeeze\n'), `${name} removed bare Squeeze brand`);
  assert.ok(doc.includes("bi('普通 AI','Normal AI')"), `${name} uses Normal AI`);
  assert.ok(doc.includes("bi('大师 AI','Master AI')"), `${name} uses Master AI`);
  assert.ok(!doc.includes("bi('标准 AI','Standard AI')"), `${name} removed ambiguous Standard AI`);
  assert.ok(doc.includes('自定义规则机制'), `${name} labels custom rule mechanism section`);

  // 5-mode demos with reduced-motion static states & localized labels
  assert.ok(doc.includes('viewBox="0 0 384 148"'), `${name} uses upgraded demo viewBox`);
  assert.ok(doc.includes('prefers-reduced-motion:reduce'), `${name} supports reduced motion`);
  assert.ok(doc.includes('.sample .pushDrop'), `${name} animates full-row push drop`);
  assert.ok(doc.includes('.sample .bombWave'), `${name} animates bomb shockwave`);
  assert.ok(doc.includes('.sample .fogLight'), `${name} animates fog vision glow`);

  // ?game=cn preserved across game start & exact /chess EN rules dict entry present
  assert.ok(doc.includes("location.pathname+(location.search.includes('game=cn')?'?game=cn':'')+(id?'#'+id:'')"), `${name} preserves ?game=cn on start`);
  assert.ok(doc.includes('常规模式：标准国际象棋规则，须解将，支持王车易位、吃过路兵、升变与逼和，无缩圈或轰炸机关。|Standard mode: Standard chess rules.'), `${name} translates /chess EN rules paragraph`);
}

// 2. Xiangqi #bench sits outside .filters
assert.ok(xq.indexOf('<section id="bench">') < xq.indexOf('<div class="filters">'), 'xiangqi #bench is outside .filters');
assert.ok(ch.includes('<div class="tableWrap"><table>'), 'chess #westStats table is scrollable');

// 3. Favicon route in Worker & LAN server
assert.ok(worker.includes("path==='/favicon.svg'||path==='/favicon.ico'"), 'worker handles favicon routes');
assert.ok(lanTail.includes("path==='/favicon.svg'||path==='/favicon.ico'"), 'lan server handles favicon routes');
assert.ok(mainDist.includes("path==='/favicon.svg'||path==='/favicon.ico'"), 'dist/main.mjs includes favicon routes');
assert.ok(mainDist.includes(JSON.stringify(xq)), 'dist/main.mjs embeds latest xiangqi.html');
assert.ok(mainDist.includes(JSON.stringify(ch)), 'dist/main.mjs embeds latest chess.html');

console.log('PASS: UI, a11y, SEO, favicon, layout & demo regression checks');
