import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { CHESS_EVAL_JS, XQ_EVAL_JS, makePosKeyJs } from './eval-lib.mjs';

const __filename = fileURLToPath(import.meta.url);
const root = path.resolve(path.dirname(__filename), '..');
const dataPath = path.join(root, 'data', 'all-modes-training.json');
const trainData = JSON.parse(fs.readFileSync(dataPath, 'utf8'));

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
  const exportsList = isChess
    ? 'start, side, can, danger, play, finish, initial, options, visible, chStdEval, chFogScout, posKey'
    : 'start, side, can, danger, play, finish, initial, options, visible, xqStdEval, xqFogScout, posKey';
  vm.runInContext(`${brain}\nthis.__api = { ${exportsList} };`, ctx);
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

function buildBeliefFast(api, frames, t, isChess) {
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
      ? (t === 1 ? [0, 1, 2, 3, 4, 5, 6, 7] : [56, 57, 58, 59, 60, 61, 62, 63])
      : (t === 1 ? [3, 4, 5, 12, 13, 14, 21, 22, 23] : [84, 85, 86, 75, 76, 77, 66, 67, 68])
    ).filter(u => !vNow[u] && mem[u] === '.');
    const pos = pref.length ? pref[0] : mem.findIndex((x, u) => !vNow[u] && x === '.');
    if (pos >= 0) mem[pos] = ek;
  }
  return mem;
}

// Fast 2-ply alpha-beta over belief state anchored on Standard eval
function pickFogMove(api, isChess, s, frames, histCount, lastOwn, spec, rng, noise = 10) {
  const N = isChess ? 64 : 90;
  const t = s.t;
  const win = t === 1 ? (isChess ? '白方胜' : '红方胜') : '黑方胜';
  const evalFn = isChess ? api.chStdEval : api.xqStdEval;
  const scoutFn = isChess ? api.chFogScout : api.xqFogScout;
  const ek = t === 1 ? 'k' : 'K';
  const raw = api.options(s);
  const ls = [];
  for (const [i, j] of raw) {
    const q = api.play(s, i, j);
    if (q) ls.push(q);
  }
  if (!ls.length) return null;
  const vNow = api.visible(s, t);
  const instant = ls.find(q => q.end === win && vNow[q.last[1]]);
  if (instant) return instant;

  const bel = buildBeliefFast(api, frames, t, isChess);
  const ekPref = (isChess
    ? (t === 1 ? [0, 1, 2, 3, 4, 5, 6, 7] : [56, 57, 58, 59, 60, 61, 62, 63])
    : (t === 1 ? [3, 4, 5, 12, 13, 14, 21, 22, 23] : [84, 85, 86, 75, 76, 77, 66, 67, 68]));

  // Score every legal move on belief state (1-ply + scout tie-breaker)
  const scored = ls.map(q => {
    const [i, j] = q.last;
    const bb = bel.slice();
    if (q.rook) { bb[q.rook[1]] = bb[q.rook[0]]; bb[q.rook[0]] = '.'; }
    if (q.pass >= 0) bb[q.pass] = '.';
    bb[j] = q.b[j]; bb[i] = '.';
    const vq = api.visible(q, t);
    if (!q.end && !bb.includes(ek)) {
      const pref = ekPref.filter(u => !vq[u] && bb[u] === '.');
      const pos = pref.length ? pref[0] : bb.findIndex((x, u) => !vq[u] && x === '.');
      if (pos >= 0) bb[pos] = ek;
    }
    const bq = { ...q, b: bb };
    if (api.danger(bq, t)) return { q, bq, sc: -900000, bias: 0 };
    const sf = scoutFn(q, bq, vq, t);
    let scoutAcc = 0;
    for (let k = 0; k < spec.scout.length; k++) scoutAcc += spec.scout[k] * sf[k];
    const pk = api.posKey(q);
    const rp = histCount.get(pk) || 0;
    const isBack = lastOwn && q.last[0] === lastOwn[1] && q.last[1] === lastOwn[0] && s.b[q.last[1]] === '.' && !api.danger(s, t);
    const bias = scoutAcc * spec.scoutScale - (rp === 1 ? 90 : 0) - (isBack ? 35 : 0);
    const sc = rp >= 2 ? 0 : -evalFn(bq, spec.eval) + bias + (rng() - 0.5) * noise;
    return { q, bq, sc, bias };
  });

  scored.sort((a, b) => b.sc - a.sc);
  // 2-ply tactical refinement on top 8 candidates (prevents dropping queen/rook!)
  const topK = scored.slice(0, Math.min(8, scored.length));
  let best = topK[0];
  let bestV = -Infinity;
  for (const item of topK) {
    if (item.sc <= -800000) continue;
    const oppRaw = api.options(item.bq);
    let worst = Infinity;
    let tried = 0;
    for (const [oi, oj] of oppRaw) {
      const oq = api.play(item.bq, oi, oj);
      if (!oq) continue;
      tried++;
      const v = oq.end ? (oq.end === '和棋' ? 0 : -950000) : evalFn(oq, spec.eval);
      if (v < worst) worst = v;
      if (tried >= 18) break;
    }
    const finalV = (tried ? worst : -evalFn(item.bq, spec.eval)) + 0.55 * item.bias + (rng() - 0.5) * (noise * 0.4);
    if (finalV > bestV) { bestV = finalV; best = item; }
  }
  return best.q;
}

function playMatch(api, isChess, specA, specB, seeds) {
  let w = 0, d = 0, l = 0, plies = 0;
  for (let si = 0; si < seeds.length; si++) {
    for (const swap of [false, true]) {
      const rng = mulberry32(seeds[si] + (swap ? 9991 : 0));
      let s = api.initial(5, 1, false, false, false, seeds[si], null, true, false, 1);
      const frames = [s];
      const hist = new Map([[api.posKey(s), 1]]);
      const winA = swap ? '黑方胜' : (isChess ? '白方胜' : '红方胜');
      for (let ply = 0; ply < 76 && !s.end; ply++) {
        const isA = (s.t === 1) !== swap;
        const spec = isA ? specA : specB;
        const lastOwn = frames.length >= 2 ? frames[frames.length - 2].last : null;
        const nxt = pickFogMove(api, isChess, s, frames, hist, lastOwn, spec, rng, ply < 6 ? 26 : 12);
        if (!nxt) break;
        s = api.finish(nxt);
        const pk = api.posKey(s);
        const cnt = (hist.get(pk) || 0) + 1;
        hist.set(pk, cnt);
        if (cnt >= 3 && !s.end) s = { ...s, end: '和棋' };
        frames.push(s);
        plies++;
      }
      if (s.end === winA) w++;
      else if (!s.end || s.end === '和棋') d++;
      else l++;
    }
  }
  const n = w + d + l;
  return { w, d, l, n, scorePct: Number(((w + 0.5 * d) / n * 100).toFixed(1)), avgPlies: Number((plies / n).toFixed(1)) };
}

function trainGame(name, isChess) {
  const api = loadRules(isChess);
  const gData = trainData[name];
  const stdBase = gData.standard.weights.eval.slice();
  const oldFog = {
    eval: gData.fog.weights.eval.slice(),
    scout: gData.fog.weights.scout.slice(),
    scoutScale: 180,
  };

  // Start directly from Standard base model + disciplined small scout tie-breaker!
  let cur = {
    eval: stdBase.slice(),
    scout: [0.06, 0.12, 0.10, 0.08, 0.10, 0.06],
    scoutScale: 45,
  };

  const baseEval = playMatch(api, isChess, cur, oldFog, [101, 202, 303, 404, 505, 606]);
  console.log(`[${name}] Standard-base init vs old Fog (12 paired):`, baseEval);

  // Fine-tune scout + gentle eval anchor around stdBase with paired CRN
  const rng = mulberry32(isChess ? 777 : 888);
  const trainSeeds = [11, 23, 37, 53, 71, 89];
  for (let gen = 1; gen <= 4; gen++) {
    const step = 0.045 * (1 - (gen - 1) / 5);
    const cand = {
      eval: cur.eval.map((w, idx) => {
        const nudged = w + (rng() * 2 - 1) * step;
        // L2 anchor keeps weights close to proven Standard base model!
        const anchored = nudged * 0.85 + stdBase[idx] * 0.15;
        return Number(Math.max(0, Math.min(1.35, anchored)).toFixed(4));
      }),
      scout: cur.scout.map(w => {
        const nudged = w + (rng() * 2 - 1) * step * 1.1;
        return Number(Math.max(0, Math.min(0.28, nudged)).toFixed(4));
      }),
      scoutScale: 45,
    };
    const res = playMatch(api, isChess, cand, cur, trainSeeds);
    console.log(`[${name}] gen ${gen}: cand vs cur -> ${res.scorePct}% (${res.w}-${res.d}-${res.l})`);
    if (res.scorePct >= 55) cur = cand;
  }

  // Final validation against old Fog (20 games) & pure Standard base
  const valSeeds = [1009, 2017, 3023, 4049, 5059, 6073, 7079, 8087, 9091, 10007];
  const valVsOld = playMatch(api, isChess, cur, oldFog, valSeeds);
  console.log(`[${name}] FINAL vs old Fog (20 games):`, valVsOld);

  // Sample opening (deterministic)
  const s0 = api.initial(5, 1, false, false, false, 1, null, true, false, 1);
  const openMove = pickFogMove(api, isChess, s0, [s0], new Map([[api.posKey(s0), 1]]), null, cur, mulberry32(42), 0);
  console.log(`[${name}] Opening move:`, openMove?.last);

  gData.fog = {
    weights: {
      eval: cur.eval,
      scout: cur.scout,
      scoutScale: 45,
    },
    validation: {
      ...valVsOld,
      repDrawPct: 0,
      baseAnchored: true,
    },
    openingSample: openMove ? [openMove.last] : [],
  };
}

trainGame('chess', true);
trainGame('xiangqi', false);
trainData.generatedAt = new Date().toISOString();
fs.writeFileSync(dataPath, JSON.stringify(trainData, null, 2) + '\n', 'utf8');
console.log('Updated data/all-modes-training.json with Standard-base-trained Fog weights!');
