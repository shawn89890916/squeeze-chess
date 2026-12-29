import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = process.cwd();
const xqHtml = fs.readFileSync(path.join(root, 'src', 'xiangqi.html'), 'utf8');
const chHtml = fs.readFileSync(path.join(root, 'src', 'chess.html'), 'utf8');
const workerUrl = 'file:///' + path.join(root, 'dist', 'main.mjs').replaceAll('\\', '/');
const worker = (await import(workerUrl)).default;

function extractScript(doc) {
  return doc.slice(doc.indexOf('<script>') + 8, doc.lastIndexOf('</script>'));
}

// 1. Client script syntax check
new vm.Script(extractScript(xqHtml), { filename: 'xq.v6.script.js' });
new vm.Script(extractScript(chHtml), { filename: 'ch.v6.script.js' });
console.log('PASS: v6 client scripts syntax valid');

// 2. Worker routing across EVERY sub-page
const roomId = 'a1b2c3d4e5f6a1b2c3d4e5f6';
const validRoutes = [
  ['/', '挤压棋局 · NavoPath', 'https://chess.navopath.com/'],
  ['/xiangqi', '中国象棋 · 挤压棋局', 'https://chess.navopath.com/xiangqi'],
  ['/xiangqi/standard', '常规中国象棋 · NavoPath', 'https://chess.navopath.com/xiangqi/standard'],
  ['/xiangqi/squeeze', '挤压中国象棋 · NavoPath', 'https://chess.navopath.com/xiangqi/squeeze'],
  ['/xiangqi/collapse', '坍塌中国象棋 · NavoPath', 'https://chess.navopath.com/xiangqi/collapse'],
  ['/xiangqi/bomb', '轰炸中国象棋 · NavoPath', 'https://chess.navopath.com/xiangqi/bomb'],
  ['/xiangqi/fog', '迷雾中国象棋 · NavoPath', 'https://chess.navopath.com/xiangqi/fog'],
  ['/xiangqi/custom', '自定义中国象棋 · NavoPath', 'https://chess.navopath.com/xiangqi/custom'],
  [`/xiangqi/room/${roomId}`, '好友联机 · 中国象棋', `https://chess.navopath.com/xiangqi/room/${roomId}`],
  ['/xiangqi/rules', '玩法规则 · 中国象棋', 'https://chess.navopath.com/xiangqi/rules'],
  ['/xiangqi/rules/fog', '迷雾规则 · 中国象棋', 'https://chess.navopath.com/xiangqi/rules/fog'],
  ['/xiangqi/history', '历史棋谱 · 中国象棋', 'https://chess.navopath.com/xiangqi/history'],
  ['/chess', '国际象棋 · 挤压棋局', 'https://chess.navopath.com/chess'],
  ['/chess/standard', '常规国际象棋 · NavoPath', 'https://chess.navopath.com/chess/standard'],
  ['/chess/squeeze', '挤压国际象棋 · NavoPath', 'https://chess.navopath.com/chess/squeeze'],
  ['/chess/collapse', '坍塌国际象棋 · NavoPath', 'https://chess.navopath.com/chess/collapse'],
  ['/chess/bomb', '轰炸国际象棋 · NavoPath', 'https://chess.navopath.com/chess/bomb'],
  ['/chess/fog', '迷雾国际象棋 · NavoPath', 'https://chess.navopath.com/chess/fog'],
  ['/chess/custom', '自定义国际象棋 · NavoPath', 'https://chess.navopath.com/chess/custom'],
  [`/chess/room/${roomId}`, '好友联机 · 国际象棋', `https://chess.navopath.com/chess/room/${roomId}`],
  ['/chess/rules', '玩法规则 · 国际象棋', 'https://chess.navopath.com/chess/rules'],
  ['/chess/rules/squeeze', '挤压规则 · 国际象棋', 'https://chess.navopath.com/chess/rules/squeeze'],
  ['/chess/history', '历史棋谱 · 国际象棋', 'https://chess.navopath.com/chess/history'],
  ['/chess/fog/', '迷雾国际象棋 · NavoPath', 'https://chess.navopath.com/chess/fog'],
];

for (const [p, expectedTitle, expectedCanonical] of validRoutes) {
  const res = await worker.fetch(new Request(`https://chess.navopath.com${p}`), {});
  assert.equal(res.status, 200, `Expected 200 for ${p}, got ${res.status}`);
  const body = await res.text();
  assert.ok(body.includes(`<title>${expectedTitle}</title>`), `${p} missing title ${expectedTitle}`);
  assert.ok(body.includes(`<meta property="og:title" content="${expectedTitle}">`), `${p} missing og:title`);
  assert.ok(body.includes(`<link rel="canonical" href="${expectedCanonical}">`), `${p} missing canonical ${expectedCanonical}`);
  if (p.startsWith('/chess')) {
    assert.ok(body.includes("GAME_SLUG='chess'"), `${p} served wrong app (expected chess)`);
  } else {
    assert.ok(body.includes("GAME_SLUG='xiangqi'"), `${p} served wrong app (expected xiangqi)`);
  }
}
console.log(`PASS: All ${validRoutes.length} Worker routes return 200 with accurate SEO meta & canonical`);

// 3. 404 HTML page for invalid paths
for (const badPath of ['/unknown', '/chess/foo', '/xiangqi/room/short', '/chess/rules/custom', '/a/b/c/d']) {
  const res = await worker.fetch(new Request(`https://chess.navopath.com${badPath}`), {});
  assert.equal(res.status, 404, `Expected 404 for ${badPath}, got ${res.status}`);
  const body = await res.text();
  assert.ok(body.includes('404') && body.includes('href="/"') && body.includes('href="/xiangqi"') && body.includes('href="/chess"'), `${badPath} missing styled 404 links`);
}
console.log('PASS: Invalid paths return styled 404 page with Lobby/Xiangqi/Chess links');

// 4. Clean removal of legacy /?game=cn links & presence of new lobby/breadcrumb/perf fixes
for (const [name, html] of [['xiangqi', xqHtml], ['chess', chHtml]]) {
  assert.equal(html.includes('?game=cn'), false, `${name} removed legacy ?game=cn`);
  assert.ok(html.includes('class="lobbyHero"') && html.includes('class="lobbyAside"'), `${name} has two-column lobbyHero layout`);
  assert.ok(html.includes("mountHeroArena($('homeDemo'),{pfx:'hd-'})"), `${name} mounts live Master AI arena on home hero`);
  assert.ok(html.includes('liveDot'), `${name} has liveDot indicator on hero arena`);
  assert.ok(html.includes('class="lobbyCard xq"') && html.includes('class="lobbyCard ch"'), `${name} has clean lobbyCard links`);
  assert.equal(html.includes('class="modeLinks"'), false, `${name} removed cluttered modeLinks pills`);
  assert.equal(html.includes('class="lobbyFoot"'), false, `${name} removed redundant lobbyFoot links`);
  assert.ok(html.includes('body:has(#pick:not([hidden])) #homeGamesBtn{display:none}'), `${name} hides redundant homeGamesBtn on lobby`);
  assert.ok(html.includes('id="crumbMode"'), `${name} has breadcrumb #crumbMode`);
  assert.ok(html.includes('id="swapGameLink"'), `${name} has #swapGameLink`);
  assert.ok(html.includes('function parseClientRoute('), `${name} has client router`);
  assert.ok(html.includes("window.addEventListener('popstate'"), `${name} handles popstate`);
  // 60fps demo fixes
  assert.ok(html.includes('.demoBoard .stone,.demoBoard .figure,.demoBoard use{filter:none!important}'), `${name} strips drop-shadow filters inside demoBoard`);
  assert.ok(html.includes('renderedIdx!==prevIdx'), `${name} avoids redundant demo DOM rebuild`);
  const dpStart = html.indexOf('function demoPush(');
  const dpSlice = html.slice(dpStart, html.indexOf('function demoFall(', dpStart));
  assert.equal(dpSlice.includes('requestAnimationFrame(release)'), false, `${name} removed rAF polling loop in demoPush`);
  assert.equal(dpSlice.includes('gRiver.animate'), false, `${name} removed gRiver opacity flash in demoPush`);
  assert.ok(html.includes("document.addEventListener('visibilitychange',onVis)"), `${name} auto-pauses demo when tab hidden`);
  assert.ok(html.includes("if(!$('pick').hidden&&!homeDemoCtl)"), `${name} mounts homeDemo once without double-mount flicker`);
}
console.log('PASS: Lobby, breadcrumb, zero legacy ?game=cn, and 60fps demo optimizations verified');
