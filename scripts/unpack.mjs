import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const raw = fs.readFileSync(path.join(root, 'backup', 'lan.mjs'), 'utf8');

function parseStringLiteral(str, startQuote) {
  let k = startQuote + 1;
  while (k < str.length) {
    if (str[k] === '\\') { k += 2; continue; }
    if (str[k] === '"') break;
    k++;
  }
  if (str[k] !== '"') throw new Error('Unterminated string literal at ' + startQuote);
  return { value: JSON.parse(str.slice(startQuote, k + 1)), end: k + 1 };
}

// 1. Extract rig & audio from line 1: const rig="...",audio="...";
if (!raw.startsWith('const rig=')) throw new Error('Unexpected start of lan.mjs');
const rigLit = parseStringLiteral(raw, 'const rig='.length);
const audioMarker = ',audio=';
if (raw.slice(rigLit.end, rigLit.end + audioMarker.length) !== audioMarker) {
  throw new Error('Expected ,audio= after rig');
}
const audioLit = parseStringLiteral(raw, rigLit.end + audioMarker.length);
if (raw.slice(audioLit.end, audioLit.end + 2) !== ';\n') {
  throw new Error('Expected ;\\n after audio');
}

const afterAudio = audioLit.end + 2;
const importMarker = "\nimport http from 'node:http'\n";
const importIdx = raw.indexOf(importMarker, afterAudio);
if (importIdx < 0) throw new Error('Could not find import http marker');

const serverCore = raw.slice(afterAudio, importIdx + 1); // ends with \n
const lanHeadEnd = raw.indexOf('const html=', importIdx);
if (lanHeadEnd < 0) throw new Error('Could not find const html= in lan tail');
const lanHead = raw.slice(importIdx + 1, lanHeadEnd); // "import http ... const rooms=new Map()\n"

const htmlLit = parseStringLiteral(raw, lanHeadEnd + 'const html='.length);
const westMarker = ';const west=';
if (raw.slice(htmlLit.end, htmlLit.end + westMarker.length) !== westMarker) {
  throw new Error('Expected ;const west= after html');
}
const westLit = parseStringLiteral(raw, htmlLit.end + westMarker.length);
const entryMarker = ';const entry=';
if (raw.slice(westLit.end, westLit.end + entryMarker.length) !== entryMarker) {
  throw new Error('Expected ;const entry= after west');
}
const afterEntry = raw.slice(westLit.end + entryMarker.length);
const entryNewline = afterEntry.indexOf('\n');
const lanTail = afterEntry.slice(entryNewline); // starts with \nhttp.createServer...

fs.writeFileSync(path.join(root, 'src', 'rig.js'), rigLit.value, 'utf8');
fs.writeFileSync(path.join(root, 'src', 'audio.b64'), audioLit.value, 'utf8');
fs.writeFileSync(path.join(root, 'src', 'xiangqi.html'), htmlLit.value, 'utf8');
fs.writeFileSync(path.join(root, 'src', 'chess.html'), westLit.value, 'utf8');
fs.writeFileSync(path.join(root, 'src', 'server-core.mjs'), serverCore, 'utf8');
fs.writeFileSync(path.join(root, 'src', 'lan-head.js'), lanHead, 'utf8');
fs.writeFileSync(path.join(root, 'src', 'lan-tail.js'), lanTail, 'utf8');

console.log('Unpacked:', {
  rigLen: rigLit.value.length,
  audioLen: audioLit.value.length,
  xiangqiHtmlLen: htmlLit.value.length,
  chessHtmlLen: westLit.value.length,
  serverCoreLen: serverCore.length,
  lanHeadLen: lanHead.length,
  lanTailLen: lanTail.length,
  serverCoreTail: serverCore.slice(-120),
});
