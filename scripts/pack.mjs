import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const rig = read('src/rig.js');
const audio = read('src/audio.b64');
const html = read('src/xiangqi.html');
const west = read('src/chess.html');
const serverCore = read('src/server-core.mjs');
const lanHead = read('src/lan-head.js');
const lanTail = read('src/lan-tail.js');
const workerTail = read('src/worker-tail.mjs');

const workerMain =
  `const rig=${JSON.stringify(rig)},audio=${JSON.stringify(audio)};\n` +
  `const html=${JSON.stringify(html)},west=${JSON.stringify(west)};\n` +
  `const lan=entry=>"const rig="+JSON.stringify(rig)+",audio="+JSON.stringify(audio)+";\\n"+${JSON.stringify(serverCore + lanHead)}+"const html="+JSON.stringify(html)+";const west="+JSON.stringify(west)+";const entry="+(entry?"'/chess'":"''")+${JSON.stringify(lanTail)};\n` +
  serverCore +
  workerTail;

const lanLocal =
  `const rig=${JSON.stringify(rig)},audio=${JSON.stringify(audio)};\n` +
  serverCore +
  lanHead +
  `const html=${JSON.stringify(html)};const west=${JSON.stringify(west)};const entry=''\n` +
  lanTail.replace(/^\n/, '');

fs.writeFileSync(path.join(root, 'dist', 'main.mjs'), workerMain, 'utf8');
fs.writeFileSync(path.join(root, 'dist', 'lan-local.mjs'), lanLocal, 'utf8');

console.log('Packed:', {
  workerMainBytes: Buffer.byteLength(workerMain, 'utf8'),
  lanLocalBytes: Buffer.byteLength(lanLocal, 'utf8'),
});
