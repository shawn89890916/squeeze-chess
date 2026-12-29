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

for (const [name, html] of [['xiangqi', xqHtml], ['chess', chHtml]]) {
  new vm.Script(extractScript(html), { filename: `${name}.v7.script.js` });
  assert.ok(html.includes('id="splitRow"'), `${name} has #splitRow setting`);
  assert.ok(html.includes('id="splitPick"'), `${name} has #splitPick toggle`);
  assert.ok(html.includes('splitPick:0'), `${name} initializes choice.splitPick`);
  assert.ok(html.includes('localSplit=mode===1&&choice.splitPick===1'), `${name} activates localSplit only for local 2-player`);
  assert.ok(html.includes('function bindSplitPane('), `${name} binds pointer handlers on #splitA and #splitB`);
  assert.ok(html.includes('.splitWrap.localSplit'), `${name} has localSplit CSS styles`);
  assert.ok(html.includes('let useFog=!!q.fog&&!q.end'), `${name} generalizes singleSideSvg to all 5 modes`);
  assert.ok(html.includes('destination(nxt,i)'), `${name} renders interactive legal move hints in split panes`);
  assert.ok(html.includes('badge17(') && html.includes('cWarn='), `${name} renders push countdown badge & collapse warning in split panes`);
  assert.ok(html.includes('q.bomb||includeSights?sights(q)'), `${name} renders bomb sights in split panes`);
  // Ensure every fogWait=true guard skips when localSplit is true
  const matches = html.match(/if\([^)]+\)\{fogWait=true/g) || [];
  assert.ok(matches.length >= 4, `${name} found ${matches.length} fogWait=true blocks`);
  for (const m of matches) {
    assert.ok(m.includes('!localSplit'), `${name} fogWait=true guard missing !localSplit: ${m}`);
  }
  assert.equal(html.includes('mode===1&&!id&&!q.analysis20&&q.k>0){fogWait=true'), false, `${name} unguarded hideAnim fogWait remains`);
  assert.equal(html.includes('mode===1&&!id&&q.fog&&!q.end&&!q.analysis20&&q.k>0){fogWait=true'), false, `${name} unguarded fogWait remains`);
}

console.log('PASS: v7 local 2-player split-screen checks passed for Xiangqi and Chess');
