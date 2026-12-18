// Simulated player for Deep Mine balance. Usage: node sim/sim.js [hours] [checkSeconds]
'use strict';
const DM = require('../engine.js');
if (process.env.BAL) Object.assign(DM.BAL, JSON.parse(process.env.BAL));

const HOURS = +(process.argv[2] || 4);
const CHECK = +(process.argv[3] || 10); // seconds between decisions
const TAPS_PER_SEC = +(process.argv[4] || 2); // hand digging while actively playing
const ACTIVE_MIN = +(process.argv[5] || 1e9); // minutes of active tapping; after that, idle check-ins only
const PRESTIGE_RATIO = +(process.env.PR || 0.6);
const CATCH = +(process.env.CATCH || 0); // chance an engaged player catches each event (0 = events off)
const CONTRACTS = +(process.env.CT || 0); // 1 = take every contract offered while active
if (process.env.CTPAY) for (const k in DM.CONTRACT_KINDS) DM.CONTRACT_KINDS[k].pay *= +process.env.CTPAY; // scale contract rewards for testing
const EAGER = process.env.EAGER === undefined ? 1 : +process.env.EAGER; // default 1 = open the next shaft as soon as it's affordable, like a real player pressing the big button; EAGER=0 = the older cautious buyer
const SITE = +(process.env.SITE || 0); // 1 = sell into Frostpeak once it opens
if (process.env.FROST) Object.assign(DM.SITES[1], JSON.parse(process.env.FROST)); // test-only site tuning
const NOWING = +(process.env.NOWING || 0); // 1 = never open museum wings (to measure their effect)
const NOEXP = +(process.env.NOEXP || 0); // 1 = never send expeditions (to measure their effect)
const EXPF = +(process.env.EXPF || 0.3); // send one when its price is at most this share of cash
// Expedition target: the reached biome of this site whose relic set is least complete (fewest found, then fewest tiers).
function expTarget(s) {
  let best = -1, bk = Infinity;
  for (let b = 0; b < 7; b++) {
    if (!DM.expReachable(s, b)) continue;
    const set = DM.relicSet(s.site)[b];
    const found = set.filter(r => s.relics[r.id]).length, tiers = set.reduce((a, r) => a + (s.relics[r.id] || 0), 0);
    if (tiers >= 15) continue;
    const k = found * 100 + tiers;
    if (k < bk) { bk = k; best = b; }
  }
  return best;
}
const QUIET = process.argv.includes('--quiet');

function soft(s) {
  const m = DM.totalMineRate(s), l = DM.liftRateS(s), w = DM.whRateS(s);
  if (m <= 0) return 0;
  const k = 4;
  return Math.pow(Math.pow(m, -k) + Math.pow(l, -k) + Math.pow(w, -k), -1 / k) * DM.sellMult(s);
}
// Each candidate: cost, do(), undo() so gains are measured without cloning.
function candidates(s) {
  const c = [];
  const n = s.shafts.length;
  if (n < DM.NSHAFTS) c.push({ kind: 'open', cost: DM.shaftUnlockCost(n),
    do: () => s.shafts.push({ level: 1, stash: 0, foreman: true, work: 0 }), undo: () => s.shafts.pop() });
  for (let i = 0; i < n; i++) c.push({ kind: 'shaft', i, cost: DM.upgradeCost(s, 'shaft', i),
    do: () => s.shafts[i].level++, undo: () => s.shafts[i].level-- });
  c.push({ kind: 'lift', cost: DM.upgradeCost(s, 'lift'), do: () => s.lift.level++, undo: () => s.lift.level-- });
  c.push({ kind: 'wh', cost: DM.upgradeCost(s, 'wh'), do: () => s.wh.level++, undo: () => s.wh.level-- });
  for (const u of DM.SHOP) if (!s.shop[u.id] && n >= u.at && u.kind !== 'offline' && u.kind !== 'tap')
    c.push({ kind: 'shop', id: u.id, cost: DM.shopCost(u), do: () => { s.shop[u.id] = 1; }, undo: () => { delete s.shop[u.id]; } });
  return c;
}

// An engaged player works toward the accepted contract first, when it's affordable.
function chaseContract(s) {
  const c = s.contract; if (!c || !c.accepted) return;
  if (process.env.CTCHASE && !process.env.CTCHASE.split(',').includes(c.kind)) return;
  const [cur, tgt] = DM.contractProgress(s, c);
  if (cur >= tgt) return;
  if (c.kind === 'level' || c.kind === 'stage') {
    const what = c.kind === 'level' ? 'shaft' : c.i, i = c.kind === 'level' ? c.i : 0;
    if (DM.multiCost(s, what, i, tgt - cur) <= s.cash) DM.upgrade(s, what, i, tgt - cur);
  } else if (c.kind === 'open' && s.cash >= DM.shaftUnlockCost(s.shafts.length)) DM.openShaft(s);
}
let active_ = true;
function decide(s) {
  let bought = 0;
  chaseContract(s);
  if (!NOEXP && !s.exp && s.shafts.length >= DM.EXP_UNLOCK) {
    // Active: scouts within a share of cash. Idle check-ins: time is scarce, so send whatever is affordable (deep first).
    const b = expTarget(s), f = active_ ? EXPF : 1;
    const kind = !active_ && DM.expCost(s, 'deep') <= s.cash ? 'deep' : 'scout';
    if (b >= 0 && DM.expCost(s, kind) <= s.cash * f) DM.startExp(s, kind, b);
  }
  for (let guard = 0; guard < 2000; guard++) {
    if (s.shafts.length && !s.shafts[0].foreman && s.cash >= DM.foremanCost(s, 'shaft', 0)) { DM.hireForeman(s, 'shaft', 0); bought++; continue; }
    if (!s.lift.foreman && s.shafts.length && s.cash >= DM.LIFT_FOREMAN) { DM.hireForeman(s, 'lift'); bought++; continue; }
    if (!s.wh.foreman && s.shafts.length && s.cash >= DM.WH_FOREMAN) { DM.hireForeman(s, 'wh'); bought++; continue; }
    let hired = false;
    for (let i = 1; i < s.shafts.length; i++) if (!s.shafts[i].foreman && s.cash >= DM.foremanCost(s, 'shaft', i)) { DM.hireForeman(s, 'shaft', i); hired = true; bought++; break; }
    if (hired) continue;
    let wing = false;
    if (!NOWING) for (const site of [0, 1]) { for (let b = 0; b < 7; b++) if (DM.wingReady(s, b, site) && s.cash >= DM.wingCost(b)) { DM.openWing(s, b, site); wing = true; bought++; break; } if (wing) break; }
    if (wing) continue;
    if (EAGER && s.shafts.length < DM.NSHAFTS && s.cash >= DM.shaftUnlockCost(s.shafts.length)) { DM.openShaft(s); bought++; continue; }
    for (const u of DM.SHOP) if ((u.kind === 'offline' || u.kind === 'tap') && !s.shop[u.id] && s.shafts.length >= u.at && s.cash >= DM.shopCost(u) * 3) { DM.buyShop(s, u.id); bought++; }
    const base = soft(s) + 1e-300;
    const inc = Math.max(DM.potentialIncome(s), 1e-9);
    let best = null, bestScore = Infinity;
    for (const c of candidates(s)) {
      c.do(); const gain = soft(s) - base; c.undo();
      if (gain <= 0) continue;
      const wait = Math.max(0, c.cost - s.cash) / inc;
      const score = c.cost / gain + wait;
      if (score < bestScore) { bestScore = score; best = c; }
    }
    if (!best || best.cost > s.cash) break;
    if (best.kind === 'open') DM.openShaft(s);
    else if (best.kind === 'shaft') DM.upgrade(s, 'shaft', best.i, 1);
    else if (best.kind === 'lift') DM.upgrade(s, 'lift', 0, 1);
    else if (best.kind === 'wh') DM.upgrade(s, 'wh', 0, 1);
    else if (best.kind === 'shop') DM.buyShop(s, best.id);
    bought++;
  }
  return bought;
}

function run() {
  const s = DM.newState(0);
  const events = [];
  const mark = (t, what) => { events.push([t, what]); if (!QUIET) console.log(DM.fmtTime(t).padStart(8), what); };
  const dt = 0.25;
  const total = HOURS * 3600;
  let nextCheck = 0, tapAcc = 0;
  let lastShafts = 0, lastBiome = -1;
  const achSeen = {};
  let t = 0;
  let evWait = DM.EVENT_FIRST[0] + Math.random() * (DM.EVENT_FIRST[1] - DM.EVENT_FIRST[0]);
  const ctStats = { offered: 0, done: 0, failed: 0, cash: 0 };
  const expStats = { n: 0, relics: 0 };
  const evStats = { spawned: 0, vein: 0, lantern: 0, buyer: 0, cash: 0 };
  for (; t < total; t += dt) {
    const active = t < ACTIVE_MIN * 60;
    if (active) {
      tapAcc += TAPS_PER_SEC * dt;
      while (tapAcc >= 1) { tapAcc--; DM.tapDig(s); }
      // kick manual stages while playing
      for (let i = 0; i < s.shafts.length; i++) DM.tapShaft(s, i);
      DM.tapLift(s); DM.tapWh(s);
    }
    // Mine events: only while the player is actively at the screen.
    if (CATCH > 0 && active && s.shafts.length && s.runEarned >= 100) {
      evWait -= dt;
      if (evWait <= 0) {
        evWait = DM.EVENT_GAP[0] + Math.random() * (DM.EVENT_GAP[1] - DM.EVENT_GAP[0]);
        evStats.spawned++;
        if (Math.random() < CATCH) {
          const type = DM.rollEventType(s, Math.random());
          const res = DM.catchEvent(s, { type, shaft: Math.floor(Math.random() * s.shafts.length) });
          evStats[type]++;
          if (res.cash) evStats.cash += res.cash;
        }
      }
    }
    if (CONTRACTS && active) {
      const r = DM.tickContract(s, dt);
      if (r && r.offer) { DM.acceptContract(s); ctStats.offered++; ctStats[r.offer.kind] = (ctStats[r.offer.kind] || 0) + 1; }
      if (r && r.done) { ctStats.done++; ctStats.cash += r.reward; }
      if (r && r.failed) ctStats.failed++;
      if (s.contract && s.contract.accepted) chaseContract(s);
    }
    DM.step(s, dt);
    active_ = active;
    { const r = DM.tickExp(s, dt); if (r) { expStats.n++; expStats.relics += r.relics.length; } }
    if (t >= nextCheck) {
      nextCheck = t + (active ? CHECK : Math.max(CHECK, 300));
      decide(s);
      if (DM.canPrestige(s)) {
        const g = DM.prestigeGain(s);
        if (g >= Math.max(5, (s.deeds + 10) * PRESTIGE_RATIO) && s.runTime > 600) {
          mark(t, `PRESTIGE #${s.prestiges + 1}: +${g} deeds (had ${s.deeds}), shafts ${s.shafts.length}, run ${DM.fmtTime(s.runTime)}`);
          if (SITE && DM.siteOpen(s, SITE)) s.nextSite = SITE;
          DM.prestige(s); lastShafts = 0; lastBiome = -1;
          if (s.site) mark(t, `new mine at ${DM.siteOf(s).name}`);
        }
      }
    }
    if (s.shafts.length !== lastShafts) {
      lastShafts = s.shafts.length;
      const b = DM.biomeOf(lastShafts - 1);
      if (lastShafts <= 3 || lastShafts % 5 === 0 || b !== lastBiome || (process.env.ALLSHAFTS && lastShafts > 25)) mark(t, `shaft ${lastShafts} (${DM.BIOMES[b].name}) cash/s ${DM.fmt(DM.potentialIncome(s))}`);
      lastBiome = b;
    }
    for (const a of DM.checkAch(s)) if (!achSeen[a.id]) { achSeen[a.id] = 1; mark(t, `ach: ${a.name}`); }
  }
  console.log('---');
  if (CATCH) console.log(`events: ${evStats.spawned} spawned, caught vein ${evStats.vein} / lantern ${evStats.lantern} / buyer ${evStats.buyer}`);
  if (CONTRACTS) console.log(`contracts: ${ctStats.offered} taken (level ${ctStats.level || 0}, stage ${ctStats.stage || 0}, earn ${ctStats.earn || 0}, dig ${ctStats.dig || 0}, open ${ctStats.open || 0}), done ${ctStats.done}, failed ${ctStats.failed}`);
  if (!NOEXP) console.log(`expeditions: ${expStats.n} back, ${expStats.relics} relics`);
  console.log(`relics: ${Object.keys(s.relics).length}/${DM.ALL_RELICS.length} kinds (frost ${DM.FROST_RELIC_LIST.filter(r => s.relics[r.id]).length}), ${DM.relicTiers(s)} tiers, ×${DM.relicMult(s).toFixed(2)}; museum wings ${DM.wingCount(s, 0)}+${DM.wingCount(s, 1)} ice ×${DM.wingMult(s).toFixed(2)}`);
  console.log(`end ${HOURS}h: deeds ${s.deeds}, prestiges ${s.prestiges}, shafts ${s.shafts.length}, best ${s.stats.bestShafts}, income/s ${DM.fmt(DM.potentialIncome(s))}, ach ${Object.keys(s.ach).length}/${DM.ACH.length}, lift ${s.lift.level} wh ${s.wh.level} shaftLv [${s.shafts.map(x => x.level).join(',')}]`);
  return { s, events };
}
if (require.main === module) run();
module.exports = { run };
