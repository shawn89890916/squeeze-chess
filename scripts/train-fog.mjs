import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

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
  vm.runInContext(
    brain + '\nthis.__api = { start, side, can, danger, play, moves, finish, initial, price, options, value };',
    ctx
  );
  return ctx.__api;
}

// Compute attack paths from attackers of side t's king
function getChecks(api, s, t, isChess) {
  const W = isChess ? 8 : 9;
  const king = s.b.indexOf(t === 1 ? 'K' : 'k');
  if (king < 0) return [];
  const res = [];
  for (let i = 0; i < s.b.length; i++) {
    if (api.side(s.b[i]) !== -t || !api.can(s, i, king)) continue;
    const p = s.b[i].toLowerCase();
    const pathSquares = [];
    const x = i % W, y = Math.floor(i / W), u = king % W, v = Math.floor(king / W);
    const dx = u - x, dy = v - y;
    if (p === 'h') {
      // Xiangqi horse leg
      const leg = Math.abs(dx) === 2 ? i + Math.sign(dx) : i + Math.sign(dy) * W;
      pathSquares.push(leg);
    } else if (p === 'r' || p === 'c' || p === 'b' || p === 'q' || p === 'k') {
      const sx = Math.sign(dx), sy = Math.sign(dy);
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        let cx = x + sx, cy = y + sy;
        while (cx !== u || cy !== v) {
          pathSquares.push(cy * W + cx);
          cx += sx; cy += sy;
        }
      }
    }
    res.push({ from: i, to: king, path: pathSquares });
  }
  return res;
}

function visibleWithCheck(api, s, t, isChess) {
  const n = isChess ? 64 : 90;
  const vis = new Uint8Array(n);
  if (!s.fog || s.end) { vis.fill(1); return vis; }
  if (!t) return vis;
  const probe = { ...s, t, ...(isChess ? { ep: t === s.t ? s.ep : -1 } : {}) };
  for (let i = 0; i < n; i++) {
    if (api.side(s.b[i]) !== t) continue;
    vis[i] = 1;
    for (let j = 0; j < n; j++) if (api.can(probe, i, j)) vis[j] = 1;
  }
  if (isChess && probe.ep >= 0) {
    for (let i = 0; i < n; i++) {
      if (api.side(s.b[i]) === t && s.b[i].toLowerCase() === 'p' && api.can(probe, i, probe.ep)) {
        vis[probe.ep + 8 * t] = 1; break;
      }
    }
  }
  const fc = s.fogCheck | 0;
  if (fc >= 1 && t === s.t) {
    const chks = getChecks(api, s, t, isChess);
    for (const c of chks) {
      vis[c.from] = 1;
      if (fc >= 2) for (const u of c.path) vis[u] = 1;
    }
  }
  return vis;
}

function buildBelief(api, frames, t, isChess) {
  const N = isChess ? 64 : 90;
  const base = frames[0].b.slice();
  const mem = base.slice();
  const origCount = {};
  for (const p of base) if (api.side(p) === -t) origCount[p] = (origCount[p] || 0) + 1;
  for (const f of frames) {
    const v = visibleWithCheck(api, f, t, isChess);
    for (let u = 0; u < N; u++) {
      if (v[u]) mem[u] = f.b[u];
      else if (api.side(mem[u]) === t) mem[u] = '.';
    }
  }
  const cur = {};
  for (let u = 0; u < N; u++) if (api.side(mem[u]) === -t) cur[mem[u]] = (cur[mem[u]] || 0) + 1;
  const vNow = visibleWithCheck(api, frames[frames.length - 1], t, isChess);
  for (const p in cur) {
    while (cur[p] > (origCount[p] || 0)) {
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

// 8 Fog-specific features from the perspective of mover side `t` after playing move `q`
function fogFeatures(api, q, bq, vis, t, isChess) {
  const N = isChess ? 64 : 90;
  const W = isChess ? 8 : 9;
  const H = isChess ? 8 : 10;
  const half = H / 2;
  let visCount = 0, enemyVis = 0, mob = 0, hanging = 0, shelter = 0, enemyPressure = 0, matDiff = 0;
  const kIdx = bq.b.indexOf(t === 1 ? 'K' : 'k');
  const ekIdx = bq.b.indexOf(t === 1 ? 'k' : 'K');
  const ownThreat = kIdx >= 0 && api.danger(bq, t) ? 1 : 0;

  for (let u = 0; u < N; u++) {
    if (vis[u]) {
      visCount++;
      const row = Math.floor(u / W);
      if (t === 1 ? row < half : row >= half) enemyVis++;
    }
    const p = bq.b[u];
    const sd = api.side(p);
    if (!sd) continue;
    const val = api.price[p.toLowerCase()] || 100;
    if (p.toLowerCase() !== 'k') matDiff += sd * t * val;
  }

  // Mobility & king shelter/pressure & hanging pieces on belief board
  const probeOwn = { ...bq, t };
  const probeOpp = { ...bq, t: -t };
  for (let i = 0; i < N; i++) {
    const p = bq.b[i];
    const sd = api.side(p);
    if (!sd) continue;
    if (sd === t) {
      if (kIdx >= 0 && Math.abs((i % W) - (kIdx % W)) <= 1 && Math.abs(Math.floor(i / W) - Math.floor(kIdx / W)) <= 1 && p.toLowerCase() !== 'k') {
        shelter++;
      }
      if (ekIdx >= 0 && api.can(probeOwn, i, ekIdx)) enemyPressure++;
      // Quick hanging check (only if not king)
      if (p.toLowerCase() !== 'k') {
        const atk = bq.b.some((ep, ei) => api.side(ep) === -t && api.can(probeOpp, ei, i));
        if (atk) hanging += (api.price[p.toLowerCase()] || 100) / 500;
      }
      // Approximate mobility (only count up to cap for speed)
      if (p.toLowerCase() !== 'k') {
        for (let j = 0; j < N; j++) if (api.can(probeOwn, i, j)) mob++;
      }
    }
  }

  return [
    visCount / N,                          // 0: total vision ratio
    enemyVis / (N / 2),                    // 1: vision inside enemy half (scouting)
    -ownThreat,                            // 2: own king threatened (penalty)
    shelter / 4,                           // 3: defenders near own king
    enemyPressure / 2,                     // 4: attacking enemy king
    mob / 40,                              // 5: mobility
    -hanging / 3,                          // 6: exposed/hanging material penalty
    Math.tanh(matDiff / 1500),             // 7: material advantage
  ];
}

// Fast deterministic RNG
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function chooseFogMove(api, frames, s, w, isChess, rng, eps = 0.08) {
  const t = s.t;
  const N = isChess ? 64 : 90;
  const ls = api.options(s).map(([i, j]) => api.play(s, i, j)).filter(Boolean);
  if (!ls.length) return null;
  const winLabel = t === 1 ? (isChess ? '白方胜' : '红方胜') : '黑方胜';
  // Check instant king capture ONLY if visible to mover (fair!)
  const vNow = visibleWithCheck(api, s, t, isChess);
  for (const q of ls) {
    if (q.end === winLabel && vNow[q.last[1]]) return q;
  }
  const belief = buildBelief(api, frames, t, isChess);
  let best = ls[0], bestScore = -Infinity;
  const scored = [];
  for (const q of ls) {
    const [i, j] = q.last;
    const bb = belief.slice();
    if (q.rook) { bb[q.rook[1]] = bb[q.rook[0]]; bb[q.rook[0]] = '.'; }
    if (q.pass >= 0) bb[q.pass] = '.';
    bb[j] = q.b[j]; bb[i] = '.';
    const vq = visibleWithCheck(api, q, t, isChess);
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
    // Immediate belief-board capture of enemy king (if legal move actually ended game it's caught above)
    let sc = 0;
    if (q.end === winLabel) sc = 1e6;
    else {
      const f = fogFeatures(api, q, bq, vq, t, isChess);
      for (let d = 0; d < w.length; d++) sc += w[d] * f[d];
      // Small deterministic jitter for diversity
      sc += (rng() - 0.5) * 0.08;
    }
    scored.push([q, sc]);
    if (sc > bestScore) { bestScore = sc; best = q; }
  }
  if (eps > 0 && rng() < eps) {
    scored.sort((a, b) => b[1] - a[1]);
    const top = scored.slice(0, Math.min(3, scored.length));
    return top[Math.floor(rng() * top.length)][0];
  }
  return best;
}

function playFogGame(api, isChess, w1, w2, fogCheck, seed, maxPlies = 120) {
  const rng = mulberry32(seed);
  let s = api.initial(5, 1, false, false, false, seed, null, true);
  s.fogCheck = fogCheck;
  const frames = [s];
  let checksCount = 0;
  let blindCheckDeaths = 0;
  let lastCheckedSide = 0;
  const sigParts = [];

  for (let ply = 0; ply < maxPlies && !s.end; ply++) {
    const inChk = api.danger(s, s.t);
    if (inChk) { checksCount++; lastCheckedSide = s.t; }
    else lastCheckedSide = 0;
    const w = s.t === 1 ? w1 : w2;
    const q = chooseFogMove(api, frames, s, w, isChess, rng, 0.09);
    if (!q) { api.finish(s); break; }
    // If previous side was in check and opponent just captured the king
    if (q.end && q.end !== '和棋' && s.b[q.last[1]].toLowerCase() === 'k' && fogCheck === 0) {
      blindCheckDeaths++;
    }
    s = api.finish(q);
    frames.push(s);
    if (ply < 16) sigParts.push(`${q.last[0]}-${q.last[1]}`);
  }
  const winLabel = isChess ? '白方胜' : '红方胜';
  let result = 0;
  if (s.end === winLabel) result = 1;
  else if (s.end === '黑方胜') result = -1;
  return {
    result,
    plies: s.k,
    decided: result !== 0,
    checksCount,
    suddenDeath: s.k <= 16 && result !== 0,
    earlyEnd: s.k <= 24 && result !== 0,
    openingSig: sigParts.join(','),
  };
}

if (!isMainThread) {
  const { task, isChess, jobs } = workerData;
  const api = loadRules(isChess);
  const out = jobs.map(j => playFogGame(api, isChess, j.w1, j.w2, j.fogCheck, j.seed, j.maxPlies || 100));
  parentPort.postMessage({ task, out });
  process.exit(0);
}

const numWorkers = Math.max(2, Math.min(8, os.cpus().length));

async function runBatch(isChess, jobs) {
  const chunkSize = Math.ceil(jobs.length / numWorkers);
  const chunks = [];
  for (let i = 0; i < jobs.length; i += chunkSize) chunks.push(jobs.slice(i, i + chunkSize));
  const parts = await Promise.all(chunks.map((chunk, idx) => new Promise((resolve, reject) => {
    const w = new Worker(__filename, { workerData: { task: idx, isChess, jobs: chunk } });
    w.on('message', m => resolve(m.out));
    w.on('error', reject);
  })));
  return parts.flat();
}

function scorePair(results) {
  // Paired games: even index => candidate is side +1, odd index => candidate is side -1
  let wins = 0, losses = 0, draws = 0;
  for (let i = 0; i < results.length; i++) {
    const r = results[i].result;
    const candSide = i % 2 === 0 ? 1 : -1;
    if (r === candSide) wins++;
    else if (r === -candSide) losses++;
    else draws++;
  }
  return { wins, losses, draws, score: (wins + 0.5 * draws) / results.length };
}

function summarizeCheckMode(results) {
  const n = results.length;
  let w1 = 0, w2 = 0, dr = 0, sudden = 0, early = 0, checks = 0;
  const plies = results.map(r => r.plies);
  const mean = plies.reduce((a, b) => a + b, 0) / n;
  const std = Math.sqrt(plies.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  const uniqueOpenings = new Set(results.map(r => r.openingSig)).size;
  for (const r of results) {
    if (r.result === 1) w1++;
    else if (r.result === -1) w2++;
    else dr++;
    if (r.suddenDeath) sudden++;
    if (r.earlyEnd) early++;
    checks += r.checksCount;
  }
  const gap = Math.abs(w1 - w2) / n * 100;
  const decidedRate = (w1 + w2) / n * 100;
  const suddenRate = sudden / n * 100;
  const diversity = uniqueOpenings / n * 100;
  // Balanced composite score (lower gap = fairer, lower sudden death = less frustrating blind mate,
  // healthy decided rate + ply spread + opening diversity)
  const score = (100 - gap) * 0.38 + decidedRate * 0.22 + (100 - suddenRate) * 0.22 + Math.min(100, std * 3.2) * 0.08 + diversity * 0.10;
  return {
    games: n,
    firstWins: w1,
    blackWins: w2,
    draws: dr,
    winGapPP: Number(gap.toFixed(2)),
    decidedPct: Number(decidedRate.toFixed(1)),
    avgPlies: Number(mean.toFixed(1)),
    plyStd: Number(std.toFixed(1)),
    suddenDeathPct: Number(suddenRate.toFixed(1)),
    earlyEndPct: Number((early / n * 100).toFixed(1)),
    avgChecks: Number((checks / n).toFixed(2)),
    openingDiversityPct: Number(diversity.toFixed(1)),
    compositeScore: Number(score.toFixed(2)),
  };
}

// Untrained baseline: pure material + mild vision only
const BASELINE = [0.05, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 2.0];

async function trainAndBenchmark(name, isChess) {
  console.log(`\n=== ${name}: Training Fog AI (${numWorkers} workers) ===`);
  let bestW = [0.22, 0.18, 0.95, 0.20, 0.55, 0.22, 0.65, 3.2];
  const gens = 4;
  const evalPairs = 16; // 32 games per candidate

  for (let g = 0; g < gens; g++) {
    const scale = 0.28 * (0.72 ** g);
    const rng = mulberry32(1000 + g * 97 + (isChess ? 500 : 0));
    const cand = bestW.map((v, i) => {
      const jitter = (rng() - 0.5) * 2 * scale * (i === 7 ? 1.8 : 1.0);
      return Number(Math.max(i === 7 ? 1.2 : 0.0, v + jitter).toFixed(4));
    });
    const jobs = [];
    for (let p = 0; p < evalPairs; p++) {
      const seed = 5000 + g * 1000 + p * 17 + (isChess ? 9999 : 0);
      jobs.push({ w1: cand, w2: bestW, fogCheck: 1, seed, maxPlies: 90 });
      jobs.push({ w1: bestW, w2: cand, fogCheck: 1, seed, maxPlies: 90 });
    }
    const res = await runBatch(isChess, jobs);
    const sc = scorePair(res);
    console.log(`Gen ${g + 1}/${gens}: cand vs best = ${sc.wins}-${sc.draws}-${sc.losses} (${(sc.score * 100).toFixed(1)}%)`);
    if (sc.score > 0.5) {
      bestW = cand;
      console.log('  -> Adopted new best weights:', bestW);
    }
  }

  // Validate trained weights vs untrained baseline (48 paired games)
  const valJobs = [];
  for (let p = 0; p < 24; p++) {
    const seed = 20000 + p * 31 + (isChess ? 7777 : 0);
    valJobs.push({ w1: bestW, w2: BASELINE, fogCheck: 1, seed, maxPlies: 100 });
    valJobs.push({ w1: BASELINE, w2: bestW, fogCheck: 1, seed, maxPlies: 100 });
  }
  const valRes = await runBatch(isChess, valJobs);
  const valScore = scorePair(valRes);
  console.log(`Validation (Trained vs Baseline): ${valScore.wins}-${valScore.draws}-${valScore.losses} (${(valScore.score * 100).toFixed(1)}%)`);

  // Empirical benchmark across fogCheck = 0 (none), 1 (source), 2 (line)
  const checkStats = {};
  const benchGames = 60;
  for (const fc of [0, 1, 2]) {
    const jobs = [];
    for (let i = 0; i < benchGames; i++) {
      jobs.push({ w1: bestW, w2: bestW, fogCheck: fc, seed: 40000 + fc * 1000 + i * 13 + (isChess ? 3333 : 0), maxPlies: 110 });
    }
    const res = await runBatch(isChess, jobs);
    checkStats[fc] = summarizeCheckMode(res);
    console.log(`  fogCheck=${fc}:`, checkStats[fc]);
  }

  let bestFc = 1, bestComp = -Infinity;
  for (const fc of [0, 1, 2]) {
    if (checkStats[fc].compositeScore > bestComp) {
      bestComp = checkStats[fc].compositeScore;
      bestFc = fc;
    }
  }
  console.log(`Recommended default fogCheck for ${name}: ${bestFc} (${['不提示', '提示攻击源', '提示攻击线路'][bestFc]})`);

  return {
    weights: bestW,
    baseline: BASELINE,
    validation: {
      wins: valScore.wins,
      draws: valScore.draws,
      losses: valScore.losses,
      scorePct: Number((valScore.score * 100).toFixed(1)),
    },
    checkModes: checkStats,
    recommendedDefault: bestFc,
  };
}

const xiangqi = await trainAndBenchmark('Xiangqi', false);
const chess = await trainAndBenchmark('Chess', true);

const dataDir = path.join(root, 'data');
fs.mkdirSync(dataDir, { recursive: true });
const outPath = path.join(dataDir, 'fog-training.json');
fs.writeFileSync(outPath, JSON.stringify({ generatedAt: new Date().toISOString(), xiangqi, chess }, null, 2), 'utf8');
console.log('\nSaved:', outPath);
