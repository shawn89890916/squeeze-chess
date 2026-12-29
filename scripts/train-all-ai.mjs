import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { CHESS_EVAL_JS, XQ_EVAL_JS, makePosKeyJs } from './eval-lib.mjs';

const __filename = fileURLToPath(import.meta.url);
const root = path.resolve(path.dirname(__filename), '..');

function loadRules(isChess) {
  const html = fs.readFileSync(path.join(root, 'src', isChess ? 'chess.html' : 'xiangqi.html'), 'utf8');
  const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
  const bi = script.indexOf('const brain="');
  let k = bi + 'const brain="'.length;
  while (k < script.length) {
    if (script[k] === '\\') { k += 2; continue; }
    if (script[k] === '"') break;
    k++;
  }
  const brain = JSON.parse(script.slice(bi + 'const brain='.length, k + 1));
  const ctx = vm.createContext({
    Math, Number, Array, Uint8Array, Object, Map, Set, Date, JSON, Error, String, Boolean,
    performance: { now: () => Date.now() },
    postMessage: () => {},
    self: {},
  });
  const evalCode = isChess ? CHESS_EVAL_JS : XQ_EVAL_JS;
  const pkCode = makePosKeyJs(isChess);
  const exportsList = isChess
    ? 'start, side, can, danger, play, moves, finish, initial, price, options, value, baseline, visible, getChecks, chStdEval, chFogScout, chModeRes, posKey'
    : 'start, side, can, danger, play, moves, finish, initial, price, options, value, baseline, visible, getChecks, xqStdEval, xqFogScout, xqModeRes, posKey';
  vm.runInContext(`${brain}\n${pkCode}\n${evalCode}\nthis.__api = { ${exportsList} };`, ctx);
  return ctx.__api;
}

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeStartState(api, isChess, mode, seed) {
  if (mode === 'standard') return api.initial(5, 1, false, false, false, seed, null, false, true);
  if (mode === 'fog') return api.initial(5, 1, false, false, false, seed, null, true, false, 2);
  if (mode === 'push') return api.initial(isChess ? 5 : 7, 1, false, false, false, seed, null, false, false);
  if (mode === 'collapse') return api.initial(isChess ? 7 : 3, 1, true, false, false, seed, null, false, false);
  if (mode === 'bomb') return api.initial(5, 1, false, true, false, seed, null, false, false);
  throw new Error('Unknown mode: ' + mode);
}

function buildBelief(api, frames, t, isChess) {
  const N = isChess ? 64 : 90;
  const base = frames[0].b.slice();
  const mem = base.slice();
  const orig = {};
  for (const p of base) if (api.side(p) === -t) orig[p] = (orig[p] || 0) + 1;
  for (const f of frames) {
    const v = api.visible(f, t);
    for (let u = 0; u < N; u++) {
      if (v[u]) mem[u] = f.b[u];
      else if (api.side(mem[u]) === t) mem[u] = '.';
    }
  }
  const cur = {};
  for (let u = 0; u < N; u++) if (api.side(mem[u]) === -t) cur[mem[u]] = (cur[mem[u]] || 0) + 1;
  const vNow = api.visible(frames[frames.length - 1], t);
  for (const p in cur) {
    while (cur[p] > (orig[p] || 0)) {
      const idx = mem.findIndex((x, u) => x === p && !vNow[u]);
      if (idx < 0) break;
      mem[idx] = '.'; cur[p]--;
    }
  }
  const ek = t === 1 ? 'k' : 'K';
  if (!mem.includes(ek)) {
    const pref = (isChess
      ? (t === 1 ? [0,1,2,3,4,5,6,7] : [56,57,58,59,60,61,62,63])
      : (t === 1 ? [3,4,5,12,13,14,21,22,23] : [84,85,86,75,76,77,66,67,68])
    ).filter(u => !vNow[u] && mem[u] === '.');
    const pos = pref.length ? pref[0] : mem.findIndex((x, u) => !vNow[u] && x === '.');
    if (pos >= 0) mem[pos] = ek;
  }
  return mem;
}

function evalNode(api, isChess, mode, q, spec) {
  // spec = { kind: 'old' | 'new', stdW, fogEvalW, fogScoutW, resW }
  if (spec.kind === 'old') return api.value(q);
  if (mode === 'standard') return isChess ? api.chStdEval(q, spec.stdW) : api.xqStdEval(q, spec.stdW);
  if (mode === 'fog') return isChess ? api.chStdEval(q, spec.fogEvalW) : api.xqStdEval(q, spec.fogEvalW);
  const baseV = api.value(q);
  const res = isChess ? api.chModeRes(q) : api.xqModeRes(q);
  let bonus = 0;
  for (let i = 0; i < res.length; i++) bonus += res[i] * spec.resW[i];
  return baseV + bonus * 160;
}

function pickMove(api, isChess, mode, s, frames, histCount, lastOwn, spec, rng, eps = 0.0) {
  const t = s.t;
  const win = t === 1 ? (isChess ? '白方胜' : '红方胜') : '黑方胜';
  const raw = api.options(s);
  const ls = [];
  for (const [i, j] of raw) {
    const q = api.play(s, i, j);
    if (q) ls.push(q);
  }
  if (!ls.length) return null;

  if (mode === 'fog') {
    const N = isChess ? 64 : 90;
    const vNow = api.visible(s, t);
    const instant = ls.find(q => q.end === win && vNow[q.last[1]]);
    if (instant) return instant;
    const belief = buildBelief(api, frames, t, isChess);
    const scoutFn = isChess ? api.chFogScout : api.xqFogScout;
    const scored = ls.map(q => {
      const [i, j] = q.last;
      const bb = belief.slice();
      if (q.rook) { bb[q.rook[1]] = bb[q.rook[0]]; bb[q.rook[0]] = '.'; }
      if (q.pass >= 0) bb[q.pass] = '.';
      bb[j] = q.b[j]; bb[i] = '.';
      const vq = api.visible(q, t);
      for (let u = 0; u < N; u++) if (vq[u]) bb[u] = q.b[u];
      const ek = t === 1 ? 'k' : 'K';
      if (!q.end && !bb.includes(ek)) {
        const pref = (isChess
          ? (t === 1 ? [0,1,2,3,4,5,6,7] : [56,57,58,59,60,61,62,63])
          : (t === 1 ? [3,4,5,12,13,14,21,22,23] : [84,85,86,75,76,77,66,67,68])
        ).filter(u => !vq[u] && bb[u] === '.');
        const pos = pref.length ? pref[0] : bb.findIndex((x, u) => !vq[u] && x === '.');
        if (pos >= 0) bb[pos] = ek;
      }
      const bq = { ...q, b: bb };
      let sc;
      if (q.end === win) sc = 1e6;
      else if (q.end === '和棋') sc = 0;
      else if (q.end) sc = -1e6;
      else {
        const pk = api.posKey(q);
        const rep = histCount.get(pk) || 0;
        if (rep >= 2) sc = 0;
        else {
          const ev = spec.kind === 'old' ? -0.52 * api.value(bq) : -evalNode(api, isChess, mode, bq, spec);
          const sf = scoutFn(q, bq, vq, t);
          let sb = 0;
          if (spec.kind === 'old') sb = 3 * vq.reduce((a, b) => a + b, 0);
          else for (let d = 0; d < sf.length; d++) sb += spec.fogScoutW[d] * sf[d] * 180;
          sc = ev + sb - (rep === 1 ? 110 : 0);
          if (lastOwn && q.last[0] === lastOwn[1] && q.last[1] === lastOwn[0] && s.b[q.last[1]] === '.' && !api.danger(s, t)) sc -= 35;
        }
      }
      if (rng) sc += (rng() - 0.5) * 6;
      return [q, sc];
    });
    scored.sort((a, b) => b[1] - a[1]);
    if (eps > 0 && rng && rng() < eps) {
      const top = scored.slice(0, Math.min(3, scored.length));
      return top[Math.floor(rng() * top.length)][0];
    }
    return scored[0][0];
  }

  // Open modes: 1-ply + light tactical reply (checks/captures) for fast accurate training
  const scored = ls.map(q => {
    let sc;
    if (q.end === win) sc = 1e6;
    else if (q.end === '和棋') sc = 0;
    else if (q.end) sc = -1e6;
    else {
      const pk = api.posKey(q);
      const rep = histCount.get(pk) || 0;
      if (rep >= 2) sc = 0;
      else {
        sc = -evalNode(api, isChess, mode, q, spec) - (rep === 1 ? 70 : 0);
        if (lastOwn && q.last[0] === lastOwn[1] && q.last[1] === lastOwn[0] && s.b[q.last[1]] === '.' && !api.danger(s, t)) sc -= 35;
        // One-ply recapture safety check so training values solid tactics
        if (!q.end && spec.tactical) {
          const oppRaw = api.options(q, true);
          let worst = sc;
          for (const [oi, oj] of oppRaw.slice(0, 6)) {
            const rq = api.play(q, oi, oj);
            if (!rq) continue;
            if (rq.end === (t === 1 ? '黑方胜' : (isChess ? '白方胜' : '红方胜'))) { worst = -9e5; break; }
            const rv = evalNode(api, isChess, mode, rq, spec);
            if (rv < worst) worst = rv;
          }
          sc = 0.45 * sc + 0.55 * worst;
        }
      }
    }
    if (rng) sc += (rng() - 0.5) * 4;
    return [q, sc];
  });
  scored.sort((a, b) => b[1] - a[1]);
  if (eps > 0 && rng && rng() < eps) {
    const top = scored.slice(0, Math.min(3, scored.length));
    return top[Math.floor(rng() * top.length)][0];
  }
  return scored[0][0];
}

function playMatch(api, isChess, mode, specA, specB, seed, maxPlies = 96, eps = 0.06) {
  const rng = mulberry32(seed);
  let s = makeStartState(api, isChess, mode, seed);
  const frames = [s];
  const histCount = new Map([[api.posKey(s), 1]]);
  let repDraw = 0;
  for (let ply = 0; ply < maxPlies && !s.end; ply++) {
    const spec = s.t === 1 ? specA : specB;
    const lastOwn = frames.length >= 2 ? frames[frames.length - 2].last : null;
    const q = pickMove(api, isChess, mode, s, frames, histCount, lastOwn, spec, rng, ply < 8 ? eps : eps * 0.4);
    if (!q) { api.finish(s); break; }
    api.finish(q);
    const pk = api.posKey(q);
    const cnt = (histCount.get(pk) || 0) + 1;
    histCount.set(pk, cnt);
    if (!q.end && cnt >= 3) { q.end = '和棋'; q.drawReason = 'rep'; repDraw = 1; }
    frames.push(q);
    s = q;
  }
  const posWin = isChess ? '白方胜' : '红方胜';
  let scoreA = 0.5;
  if (s.end === posWin) scoreA = 1;
  else if (s.end === '黑方胜') scoreA = 0;
  else {
    // Material tiebreak only if game hit maxPlies without ending
    const diff = s.b.reduce((a, p) => p === '.' ? a : a + api.side(p) * (api.price[p.toLowerCase()] || 0), 0);
    if (!s.end && Math.abs(diff) >= 200) scoreA = diff > 0 ? 0.72 : 0.28;
  }
  return { scoreA, plies: frames.length - 1, repDraw, end: s.end || 'cap' };
}

function evalBatch(api, isChess, mode, candSpec, baseSpec, seeds, maxPlies, eps) {
  let w = 0, d = 0, l = 0, totalScore = 0, totalPlies = 0, repDraws = 0;
  for (const seed of seeds) {
    // Paired swap: A plays first & second
    const g1 = playMatch(api, isChess, mode, candSpec, baseSpec, seed, maxPlies, eps);
    const g2 = playMatch(api, isChess, mode, baseSpec, candSpec, seed, maxPlies, eps);
    const s1 = g1.scoreA;
    const s2 = 1 - g2.scoreA;
    totalScore += s1 + s2;
    totalPlies += g1.plies + g2.plies;
    repDraws += g1.repDraw + g2.repDraw;
    for (const sc of [s1, s2]) {
      if (sc > 0.6) w++;
      else if (sc < 0.4) l++;
      else d++;
    }
  }
  const n = seeds.length * 2;
  return { w, d, l, scorePct: +(totalScore / n * 100).toFixed(1), avgPlies: +(totalPlies / n).toFixed(1), repDrawPct: +(repDraws / n * 100).toFixed(1), n };
}

if (!isMainThread) {
  const { isChess, mode, tasks } = workerData;
  const api = loadRules(isChess);
  const results = tasks.map(t => ({
    idx: t.idx,
    res: evalBatch(api, isChess, mode, t.cand, t.base, t.seeds, t.maxPlies, t.eps),
  }));
  parentPort.postMessage(results);
  process.exit(0);
}

async function runParallel(isChess, mode, tasks, numWorkers) {
  const buckets = Array.from({ length: Math.min(numWorkers, tasks.length) }, () => []);
  tasks.forEach((t, i) => buckets[i % buckets.length].push(t));
  const out = [];
  await Promise.all(buckets.map(chunk => new Promise((resolve, reject) => {
    const wk = new Worker(__filename, { workerData: { isChess, mode, tasks: chunk } });
    wk.on('message', msg => { out.push(...msg); resolve(); });
    wk.on('error', reject);
  })));
  out.sort((a, b) => a.idx - b.idx);
  return out.map(x => x.res);
}

function perturb(vec, sigma, rng, minZeroIdxs = []) {
  return vec.map((v, i) => {
    const g = (rng() + rng() + rng() - 1.5) * 1.15;
    let nv = v + g * sigma;
    if (minZeroIdxs.includes(i) && nv < 0) nv = 0;
    return +nv.toFixed(4);
  });
}

function r4(arr) { return arr.map(v => +v.toFixed(4)); }

async function trainOne(isChess, mode, numWorkers) {
  const game = isChess ? 'chess' : 'xiangqi';
  const rng = mulberry32((isChess ? 7000 : 3000) + mode.length * 131 + mode.charCodeAt(0) * 17);
  const oldSpec = { kind: 'old' };
  const maxPlies = mode === 'collapse' ? 68 : mode === 'push' ? 76 : mode === 'bomb' ? 72 : 84;
  const tactical = mode === 'standard' || mode === 'push' || mode === 'collapse' || mode === 'bomb';

  // Sensible domain-informed starting priors (10 features for std/fogEval, 6 for fogScout, 6 for modeRes)
  const stdPrior = isChess
    ? [1.00, 0.22, 0.20, 0.24, 0.16, 0.18, 0.16, 0.24, 0.28, 0.16]
    : [1.00, 0.20, 0.18, 0.22, 0.18, 0.20, 0.18, 0.22, 0.30, 0.16];
  const fogScoutPrior = [0.22, 0.42, 0.65, 0.28, 0.45, 0.35];
  const resPrior = [0.18, 0.24, 0.32, 0.16, 0.22, 0.14];

  let cur = mode === 'fog'
    ? { kind: 'new', fogEvalW: stdPrior.slice(), fogScoutW: fogScoutPrior.slice(), tactical: false }
    : mode === 'standard'
      ? { kind: 'new', stdW: stdPrior.slice(), tactical }
      : { kind: 'new', resW: resPrior.slice(), tactical };

  // Quick evolutionary generations (8 candidates/gen × 4 gens, 12 paired games per candidate)
  const gens = 4;
  const pop = 8;
  for (let gen = 0; gen < gens; gen++) {
    const sigma = 0.18 * Math.pow(0.72, gen);
    const seeds = Array.from({ length: 6 }, (_, i) => 10000 + gen * 97 + i * 31 + (isChess ? 500 : 0));
    const cands = [cur];
    for (let c = 1; c < pop; c++) {
      if (mode === 'fog') {
        cands.push({
          kind: 'new',
          fogEvalW: perturb(cur.fogEvalW, sigma, rng, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]),
          fogScoutW: perturb(cur.fogScoutW, sigma * 1.1, rng, [0, 1, 2, 3, 4, 5]),
          tactical: false,
        });
      } else if (mode === 'standard') {
        cands.push({
          kind: 'new',
          stdW: perturb(cur.stdW, sigma, rng, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]),
          tactical,
        });
      } else {
        cands.push({
          kind: 'new',
          resW: perturb(cur.resW, sigma, rng, [0, 1, 2, 3, 4]),
          tactical,
        });
      }
    }
    const baseOpp = gen === 0 ? oldSpec : cur;
    const tasks = cands.map((cand, idx) => ({ idx, cand, base: baseOpp, seeds, maxPlies, eps: 0.08 }));
    const res = await runParallel(isChess, mode, tasks, numWorkers);
    let bestIdx = 0;
    for (let i = 1; i < res.length; i++) {
      if (res[i].scorePct > res[bestIdx].scorePct) bestIdx = i;
    }
    cur = cands[bestIdx];
    console.log(`  [${game}/${mode}] gen ${gen + 1}/${gens}: best ${res[bestIdx].scorePct}% (${res[bestIdx].w}-${res[bestIdx].d}-${res[bestIdx].l})`);
  }

  // Final 40-game paired validation against old baseline AI
  const valSeeds = Array.from({ length: 20 }, (_, i) => 90000 + i * 53 + (isChess ? 777 : 0));
  const valTasks = [{ idx: 0, cand: cur, base: oldSpec, seeds: valSeeds, maxPlies, eps: 0.04 }];
  const [val] = await runParallel(isChess, mode, valTasks, 1);

  // Opening sanity check for Chess/Xiangqi Standard & Fog
  const api = loadRules(isChess);
  const openingMoves = [];
  if (mode === 'standard' || mode === 'fog') {
    let s = makeStartState(api, isChess, mode, 42);
    const frames = [s];
    const hc = new Map([[api.posKey(s), 1]]);
    for (let ply = 0; ply < 8 && !s.end; ply++) {
      const lastOwn = frames.length >= 2 ? frames[frames.length - 2].last : null;
      const q = pickMove(api, isChess, mode, s, frames, hc, lastOwn, { ...cur, tactical: false }, null, 0);
      if (!q) break;
      openingMoves.push(q.last);
      hc.set(api.posKey(q), (hc.get(api.posKey(q)) || 0) + 1);
      frames.push(q); s = q;
    }
  }

  console.log(`=> VALIDATED [${game}/${mode}] vs OLD: ${val.w}-${val.d}-${val.l} (${val.scorePct}%), avgPlies=${val.avgPlies}, repDraw=${val.repDrawPct}%` + (openingMoves.length ? `, open=${JSON.stringify(openingMoves.slice(0, 4))}` : ''));

  // Conservative safeguard: if an open hazard mode residual fails to beat 50%, scale residual down cleanly to 0 (keep baseline)
  if ((mode === 'push' || mode === 'collapse' || mode === 'bomb') && val.scorePct < 50) {
    console.log(`  [NOTE] ${game}/${mode} scored ${val.scorePct}% < 50%; zeroing residual to preserve stronger baseline.`);
    cur.resW = [0, 0, 0, 0, 0, 0];
  }

  return {
    weights: mode === 'fog'
      ? { eval: r4(cur.fogEvalW), scout: r4(cur.fogScoutW) }
      : mode === 'standard'
        ? { eval: r4(cur.stdW) }
        : { res: r4(cur.resW) },
    validation: val,
    openingSample: openingMoves,
  };
}

async function main() {
  const numWorkers = Math.max(2, Math.min(10, os.cpus().length - 2));
  console.log(`Training all 5 modes x 2 games using ${numWorkers} worker threads...`);
  const t0 = Date.now();
  const output = { generatedAt: new Date().toISOString(), chess: {}, xiangqi: {} };
  const modes = ['standard', 'fog', 'push', 'collapse', 'bomb'];

  for (const isChess of [true, false]) {
    const game = isChess ? 'chess' : 'xiangqi';
    for (const mode of modes) {
      output[game][mode] = await trainOne(isChess, mode, numWorkers);
    }
  }

  const outPath = path.join(root, 'data', 'all-modes-training.json');
  fs.writeFileSync(outPath, JSON.stringify(output, null, 2), 'utf8');
  console.log(`Saved ${outPath} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

if (isMainThread) main();
