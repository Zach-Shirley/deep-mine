// Deep Mine engine: pure game logic shared by the browser and the Node simulator.
(function (root) {
  'use strict';

  const SAVE_VERSION = 1;

  const BIOMES = [
    { id: 'topsoil', name: 'Topsoil', rock: '#6b4a2f', rock2: '#7d5737', dark: '#3a2616', accent: '#a8743f' },
    { id: 'granite', name: 'Granite Deep', rock: '#5a5f66', rock2: '#6c727a', dark: '#2c3035', accent: '#9aa3ad' },
    { id: 'crystal', name: 'Crystal Caves', rock: '#3b2f5c', rock2: '#4a3b72', dark: '#1d1733', accent: '#b98cff' },
    { id: 'magma', name: 'Magma Depths', rock: '#4a1f19', rock2: '#5c2a20', dark: '#220c09', accent: '#ff7a2a' },
    { id: 'ruins', name: 'Ancient Ruins', rock: '#5c5236', rock2: '#6e6343', dark: '#2b2617', accent: '#e8c45a' },
    { id: 'core', name: 'The Core', rock: '#1d2b3a', rock2: '#24384c', dark: '#0b1118', accent: '#5ff2e0' },
    { id: 'starfall', name: 'Starfall Hollow', rock: '#241a3c', rock2: '#30244f', dark: '#0c0818', accent: '#e8dcff' },
  ];

  const ORES = [
    ['Coal', '#2b2b2b'], ['Copper', '#d9733b'], ['Tin', '#b9c0c4'], ['Iron', '#a35b45'], ['Lead', '#6d7585'],
    ['Silver', '#dfe6ec'], ['Nickel', '#9fae9a'], ['Gold', '#ffd23f'], ['Platinum', '#e6f2f5'], ['Cobalt', '#3f6fd8'],
    ['Quartz', '#f4f0ff'], ['Amethyst', '#a35cff'], ['Topaz', '#ffb347'], ['Sapphire', '#2f6bff'], ['Emerald', '#2fdc7a'],
    ['Obsidian', '#1a1020'], ['Sulfur', '#f1e24a'], ['Fire Opal', '#ff6a3d'], ['Ruby', '#e0115f'], ['Dragonstone', '#ff2d2d'],
    ['Relic Bronze', '#c58a3a'], ['Glyph Stone', '#8fd1c4'], ['Idol Gold', '#ffcc33'], ['Sunmetal', '#ffef7a'], ['Starglass', '#bfe8ff'],
    ['Mantle Iron', '#7a3d3d'], ['Heartcrystal', '#ff5fa8'], ['Voidstone', '#4b2a7a'], ['Aether', '#9ffcff'], ['Core Shard', '#5ff2e0'],
    ['Meteoric Iron', '#8c8fa8'], ['Stardust', '#fff3b0'], ['Nebulite', '#c77dff'], ['Comet Ice', '#bff6ff'], ['Starheart', '#ffffff'],
  ];

  const NSHAFTS = ORES.length; // 35

  // --- Mine sites. Home Valley is where every save starts; Frostpeak opens once you have dug to the
  // Magma Depths (best 16 shafts) and is picked when you sell. A site swaps the biome and ore lists
  // in place (BIOMES/ORES keep their identity, so every lookup follows) and tilts the flow.
  const SITES = [
    { id: 'valley', name: 'Home Valley', desc: 'The old seam. Balanced in every way.', mine: 1, haul: 1, relic: 1, biomes: BIOMES.slice(), ores: ORES.slice() },
    { id: 'frost', name: 'Frostpeak', desc: 'Rich frozen seams: shafts dig ×1.2, but the elevator and warehouse move ×0.6 in the cold. New ores, new biomes.', mine: 1.2, haul: 0.6, relic: 1,
      biomes: [
        { id: 'snowcap', name: 'Snowcap', rock: '#7d8a9c', rock2: '#93a2b4', dark: '#465264', accent: '#ffffff' },
        { id: 'blueice', name: 'Blue Ice', rock: '#3f6f9a', rock2: '#4f82b0', dark: '#1f3a55', accent: '#bfe9ff' },
        { id: 'lake', name: 'Frozen Lake', rock: '#2f5a6a', rock2: '#3a6e80', dark: '#163038', accent: '#7ff0ff' },
        { id: 'geyser', name: 'Geyser Vents', rock: '#3a3a44', rock2: '#4a4a56', dark: '#1a1a22', accent: '#ff9a6a' },
        { id: 'tombs', name: 'Mammoth Tombs', rock: '#6a6458', rock2: '#7c7668', dark: '#332f28', accent: '#f2e8d0' },
        { id: 'heart', name: 'Glacier Heart', rock: '#1f3f5a', rock2: '#28506e', dark: '#0c1c2a', accent: '#9ff6ff' },
        { id: 'aurora', name: 'Aurora Deep', rock: '#14283a', rock2: '#1c364c', dark: '#06101a', accent: '#7dff9a' },
      ],
      ores: [
        ['Peat Ice', '#5a6a7a'], ['Rimecopper', '#d98a6a'], ['Frost Tin', '#cfe0ea'], ['Glacier Iron', '#8a9ab0'], ['Snow Lead', '#7d8aa0'],
        ['Icesilver', '#e8f4ff'], ['Bluenickel', '#8fb8c8'], ['Frost Gold', '#ffe28a'], ['Polar Platinum', '#f0fbff'], ['Deep Cobalt', '#2f5fd8'],
        ['Snow Quartz', '#ffffff'], ['Ice Opal', '#bfe9ff'], ['Aquamarine', '#5fd8e8'], ['Frost Sapphire', '#3f8aff'], ['Glacier Jade', '#5fe8b0'],
        ['Basalt', '#6a6a80'], ['Geyser Salt', '#f4f0e0'], ['Steam Agate', '#ff9a6a'], ['Vent Garnet', '#c8204a'], ['Boilstone', '#ff5a3a'],
        ['Ivory', '#f2e8d0'], ['Tusk Amber', '#ffb347'], ['Rune Ice', '#9fe8ff'], ['Tomb Gold', '#ffcc33'], ['Frozen Sunstone', '#ffe07a'],
        ['Permafrost Iron', '#5a7a9a'], ['Coldfire', '#7affd8'], ['Winterglass', '#cfe8ff'], ['Rime Heart', '#ff8ad8'], ['Glacier Shard', '#9ff6ff'],
        ['Aurora Iron', '#8ca8a0'], ['Polar Dust', '#fffbe0'], ['Aurorite', '#7dff9a'], ['Skyfrost', '#bff6ff'], ['Northstar', '#ffffff'],
      ] },
  ];
  const SITE_UNLOCK = 16; // best shafts ever opened before Frostpeak is on offer
  function siteOf(s) { return SITES[s.site] || SITES[0]; }
  function siteBest(s, k) { const sb = s.stats.siteBest; return (sb && sb[k]) || 0; }
  function siteOpen(s, k) { return k === 0 || (k > 0 && k < SITES.length && s.stats.bestShafts >= SITE_UNLOCK); }
  function applySite(s) { const S = siteOf(s); BIOMES.splice(0, BIOMES.length, ...S.biomes); ORES.splice(0, ORES.length, ...S.ores); }

  function biomeOf(i) { return Math.min(BIOMES.length - 1, Math.floor(i / 5)); }

  // Milestone multipliers at certain levels.
  const MILESTONES = [10, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500];
  function milestoneMult(L) {
    let m = 1;
    for (const t of MILESTONES) if (L >= t) m *= 2; else break;
    return m;
  }
  function nextMilestone(L) {
    for (const t of MILESTONES) if (L < t) return t;
    return null;
  }

  // --- Balance knobs (the simulator tunes these) ---
  const BAL = {
    V: 6,          // ore value growth per shaft
    UC: 2.2,       // extra unlock-cost growth per shaft (cost grows V*UC per shaft); 2.1 until layer 8 (eager sim), 2.18 until layer 10 (museum wings)
    UP: 1.5,       // extra upgrade-cost growth per shaft
    SG: 1.14,      // shaft upgrade cost growth per level
    LG: 1.15,      // elevator/warehouse cost growth per level
    LR: 1.11,      // elevator/warehouse rate growth per level
    SHOPF: 1.5,    // shop price as a multiple of the gate shaft's unlock cost
    DEED_LOG0: 7, DEED_K: 5,
    WING: 1.05,    // museum: ore sales multiplier per open wing (kept through selling)
    WINGC: 4,      // museum wing price as a multiple of the unlock cost of the shaft 2 below that biome
    EXPC: 1,       // expedition price multiplier (price = minutes of current income)
    LATE0: 30,     // Starfall: past this shaft index the unlock cost grows more slowly...
    LATE: 0.5,     // ...by this factor per shaft (1 = no taper; added layer 17: all 35 shafts ~13-16h instead of ~22h)
  };

  // --- Shafts ---
  function scale(i) { return Math.pow(BAL.V, i); }
  function shaftUnlockCost(i) { return i === 0 ? 10 : 40 * Math.pow(BAL.V * BAL.UC, i) * Math.pow(BAL.LATE, Math.max(0, i - BAL.LATE0)); }
  function shaftRate(i, L) { return L <= 0 ? 0 : 1.0 * scale(i) * L * milestoneMult(L); }
  function shaftUpCost(i, L) { return 5 * scale(i) * Math.pow(BAL.UP, i) * Math.pow(BAL.SG, L - 1); }
  function shaftForemanCost(i) { return i === 0 ? 25 : shaftUnlockCost(i) * 1.5; }
  function shaftWorkers(L) { return Math.min(5, 1 + Math.floor(L / 20)); }

  // --- Elevator & Warehouse (rates in value per second) ---
  function msCount(L) { let c = 0; for (const t of MILESTONES) if (L >= t) c++; return c; }
  function liftRate(L) { return 1.4 * L * Math.pow(BAL.LR, L - 1) * Math.pow(1.5, msCount(L)); }
  function liftUpCost(L) { return 8 * Math.pow(BAL.LG, L - 1); }
  function whRate(L) { return 1.6 * L * Math.pow(BAL.LR, L - 1) * Math.pow(1.5, msCount(L)); }
  function whUpCost(L) { return 9 * Math.pow(BAL.LG, L - 1); }
  const LIFT_FOREMAN = 40, WH_FOREMAN = 65;

  // --- Shop (one-time upgrades sold for cash; reset on prestige) ---
  // kind: mine (shaft output), lift, wh, sell (sale value), tap, offline.
  // `at` = shafts you must have open before it is on sale; price scales with that depth.
  const SHOP = [
    { id: 'gloves', name: 'Thick Gloves', desc: 'Digging by hand pays ×5', kind: 'tap', mult: 5, at: 1, cost: 300 },
    { id: 'picks', name: 'Steel Picks', desc: 'All shafts dig ×2', kind: 'mine', mult: 2, at: 2 },
    { id: 'cage', name: 'Wider Cage', desc: 'Elevator carries ×2', kind: 'lift', mult: 2, at: 2 },
    { id: 'carts', name: 'Rail Carts', desc: 'Warehouse hauls ×2', kind: 'wh', mult: 2, at: 3 },
    { id: 'logbook', name: 'Night Shift Log', desc: 'Offline earnings cap 4h → 8h', kind: 'offline', hours: 8, at: 3 },
    { id: 'sorting', name: 'Ore Sorting', desc: 'Ore sells for ×1.5', kind: 'sell', mult: 1.5, at: 4 },
    { id: 'lamps', name: 'Carbide Lamps', desc: 'All shafts dig ×2', kind: 'mine', mult: 2, at: 5 },
    { id: 'winch', name: 'Steam Winch', desc: 'Elevator carries ×2', kind: 'lift', mult: 2, at: 6 },
    { id: 'trucks', name: 'Haul Trucks', desc: 'Warehouse hauls ×2', kind: 'wh', mult: 2, at: 7 },
    { id: 'jackhammer', name: 'Jackhammer', desc: 'Digging by hand pays ×10', kind: 'tap', mult: 10, at: 7 },
    { id: 'drills', name: 'Pneumatic Drills', desc: 'All shafts dig ×2', kind: 'mine', mult: 2, at: 9 },
    { id: 'assay', name: 'Assay Office', desc: 'Ore sells for ×1.5', kind: 'sell', mult: 1.5, at: 11 },
    { id: 'counter', name: 'Counterweights', desc: 'Elevator carries ×2', kind: 'lift', mult: 2, at: 12 },
    { id: 'conveyor', name: 'Surface Conveyor', desc: 'Warehouse hauls ×2', kind: 'wh', mult: 2, at: 13 },
    { id: 'night2', name: 'Graveyard Shift', desc: 'Offline earnings cap → 12h', kind: 'offline', hours: 12, at: 14 },
    { id: 'rigs', name: 'Boring Rigs', desc: 'All shafts dig ×2', kind: 'mine', mult: 2, at: 15 },
    { id: 'exchange', name: 'Gem Exchange', desc: 'Ore sells for ×1.5', kind: 'sell', mult: 1.5, at: 17 },
    { id: 'maglev', name: 'Maglev Lift', desc: 'Elevator carries ×2', kind: 'lift', mult: 2, at: 18 },
    { id: 'freight', name: 'Freight Rail', desc: 'Warehouse hauls ×2', kind: 'wh', mult: 2, at: 19 },
    { id: 'lasers', name: 'Mining Lasers', desc: 'All shafts dig ×2', kind: 'mine', mult: 2, at: 21 },
    { id: 'heatsuits', name: 'Heat Suits', desc: 'Ore sells for ×1.5', kind: 'sell', mult: 1.5, at: 23 },
    { id: 'gravity', name: 'Gravity Lift', desc: 'Elevator carries ×2', kind: 'lift', mult: 2, at: 24 },
    { id: 'teleport', name: 'Ore Teleporter', desc: 'Warehouse hauls ×2', kind: 'wh', mult: 2, at: 25 },
    { id: 'coretap', name: 'Core Tap', desc: 'All shafts dig ×2', kind: 'mine', mult: 2, at: 27 },
    { id: 'market', name: 'Deep Market', desc: 'Ore sells for ×2', kind: 'sell', mult: 2, at: 29 },
    { id: 'starforge', name: 'Star Forge', desc: 'All shafts dig ×2', kind: 'mine', mult: 2, at: 31 },
    { id: 'skylift', name: 'Sky Hook', desc: 'Elevator carries ×2', kind: 'lift', mult: 2, at: 32 },
    { id: 'comet', name: 'Comet Freight', desc: 'Warehouse hauls ×2', kind: 'wh', mult: 2, at: 33 },
    { id: 'meteor', name: 'Meteor Auction', desc: 'Ore sells for ×2', kind: 'sell', mult: 2, at: 34 },
  ];
  function shopCost(u) { return u.cost || BAL.SHOPF * shaftUnlockCost(u.at); }


  // --- Relics: rare finds from automated shafts. Kept forever (survive selling the mine). ---
  // Each biome holds 3 relics; repeat finds raise a relic's tier (max 5). Each tier: +5% ore sales.
  const RELICS = [
    ['Fossil Fern', 'Old Lantern', 'Pioneer Pick'],
    ['Granite Geode', 'Silver Locket', 'Prospector Map'],
    ['Singing Crystal', 'Prism Heart', 'Glow Moth'],
    ['Ember Egg', 'Obsidian Mirror', 'Salamander Scale'],
    ['Sun Idol', 'Glyph Tablet', 'Crown of the Deep'],
    ['Core Compass', 'Star Seed', 'Heart of the World'],
    ['Fallen Star', 'Comet Tail', 'Brass Orrery'],
  ].map((names, b) => names.map((name, k) => ({ id: 'r' + b + k, name, biome: b, site: 0 })));
  const RELIC_LIST = [].concat.apply([], RELICS);
  // Frostpeak digs up its own relics (ids f<biome><k>), with its own Ice Hall wings at the museum.
  const FROST_RELICS = [
    ['Snow Goggles', 'Frozen Pinecone', 'Ice Axe Head'],
    ['Blue Ice Bead', 'Frost Fern Print', 'Lost Mitten'],
    ['Lake Pearl', 'Bone Skate', 'Fishing Charm'],
    ['Steam Whistle', 'Sulfur Rose', 'Vent Opal'],
    ['Tusk Carving', 'Woolly Tuft', 'Ancient Spearhead'],
    ['Glacier Eye', 'Frozen Clock', 'Ice Crown'],
    ['Aurora Shard', 'Night Lantern', 'Sky Loom'],
  ].map((names, b) => names.map((name, k) => ({ id: 'f' + b + k, name, biome: b, site: 1 })));
  const FROST_RELIC_LIST = [].concat.apply([], FROST_RELICS);
  const ALL_RELICS = RELIC_LIST.concat(FROST_RELIC_LIST);
  function relicSet(site) { return site === 1 ? FROST_RELICS : RELICS; }
  function relicById(id) { return ALL_RELICS.find(r => r.id === id); }
  const RELIC_MAX = 5, RELIC_BONUS = 0.05;
  const RELIC_MEAN = 900; // base seconds between finds per biome; grows with that biome's collection
  function relicTiers(s) { let t = 0; for (const k in s.relics) t += s.relics[k]; return t; }
  function relicMult(s) { return 1 + RELIC_BONUS * relicTiers(s); }
  function relicBiomes(s) {
    const set = [];
    for (let i = 0; i < s.shafts.length; i++) if (s.shafts[i].foreman) { const b = biomeOf(i); if (set.indexOf(b) < 0) set.push(b); }
    return set;
  }
  function biomeTiers(s, b) { let t = 0; for (const r of relicSet(s.site)[b]) t += s.relics[r.id] || 0; return t; }
  function relicMean(s, b) { return RELIC_MEAN * (1 + biomeTiers(s, b)) / siteOf(s).relic; }
  function biomeRelicsLeft(s, b, site) { return relicSet(site == null ? s.site : site)[b].filter(r => (s.relics[r.id] || 0) < RELIC_MAX); }
  function grantRelic(s, b, rnd, site) {
    const left = biomeRelicsLeft(s, b, site);
    if (!left.length) return null;
    const r = left[Math.floor((rnd || Math.random)() * left.length)];
    s.relics[r.id] = (s.relics[r.id] || 0) + 1;
    s.stats.relicFinds = (s.stats.relicFinds || 0) + 1;
    return { relic: r, tier: s.relics[r.id] };
  }
  // --- Museum: each biome's wing opens once all 3 of its relics are found, for a cash price.
  // Open wings are kept forever (like relics) and each adds ×WING_MULT to ore sales.
  function wingCost(b) { return BAL.WINGC * shaftUnlockCost(Math.min(NSHAFTS - 1, b * 5 + 6)); }
  function wingCount(s, site) { let n = 0; for (const k in s.wings) if (s.wings[k] && (site == null || (k[0] === 'f') === (site === 1))) n++; return n; }
  function wingMult(s) { return Math.pow(BAL.WING, wingCount(s)); }
  // Home wings are keyed by biome index (as saved since layer 10); Ice Hall wings by 'f' + index.
  function wingKey(site, b) { return site === 1 ? 'f' + b : String(b); }
  function wingOpen(s, b, site) { return !!s.wings[wingKey(site == null ? s.site : site, b)]; }
  function wingReady(s, b, site) { if (site == null) site = s.site; return !wingOpen(s, b, site) && relicSet(site)[b].every(r => (s.relics[r.id] || 0) >= 1); }
  function openWing(s, b, site) {
    if (site == null) site = s.site;
    if (!wingReady(s, b, site) || s.cash < wingCost(b)) return false;
    s.cash -= wingCost(b);
    s.wings[wingKey(site, b)] = 1;
    return true;
  }
  // Called from step: returns finds this tick.
  function rollRelics(s, dt, rnd) {
    const got = [];
    rnd = rnd || Math.random;
    for (const b of relicBiomes(s)) if (rnd() < dt / relicMean(s, b)) { const g = grantRelic(s, b, rnd); if (g) got.push(g); }
    return got;
  }


  // --- Expeditions: from EXP_UNLOCK shafts, pay some minutes of current income to send a crew to a biome
  // you have reached this run. They come back after a while (time away counts) with relics from that biome,
  // or cash if that biome's relics are all at tier 5. One at a time; an expedition out keeps going if you sell.
  const EXP_UNLOCK = 10;
  const EXPS = {
    scout: { name: 'Scouting Trip', secs: 900, finds: 1, mins: 4 },
    deep: { name: 'Deep Expedition', secs: 3600, finds: 3, mins: 15 },
  };
  function expOpen(s) { return s.shafts.length >= EXP_UNLOCK || !!s.exp; }
  function expCost(s, kind) { return Math.max(1000, potentialIncome(s) * 60 * EXPS[kind].mins * BAL.EXPC); }
  function expReachable(s, b) { return b >= 0 && b < BIOMES.length && b * 5 < s.shafts.length; }
  function startExp(s, kind, b) {
    if (s.exp || !EXPS[kind] || s.shafts.length < EXP_UNLOCK || !expReachable(s, b)) return false;
    const c = expCost(s, kind);
    if (s.cash < c) return false;
    s.cash -= c;
    s.exp = { kind, b, site: s.site, t: EXPS[kind].secs, paid: c };
    return true;
  }
  // Advance the expedition by dt seconds; returns {exp, relics, cash} when it comes back.
  function tickExp(s, dt, rnd) {
    const e = s.exp;
    if (!e) return null;
    e.t -= dt;
    if (e.t > 0) return null;
    s.exp = null;
    s.stats.exps = (s.stats.exps || 0) + 1;
    const relics = [];
    let cash = 0;
    for (let k = 0; k < EXPS[e.kind].finds; k++) {
      const g = grantRelic(s, e.b, rnd, e.site);
      if (g) relics.push(g); else cash += (e.paid || 0) * 1.5;
    }
    if (cash) earn(s, cash);
    return { exp: e, relics, cash };
  }

  // --- Mine events (active play only; spawned by the page, never offline) ---
  // vein: instant cash worth 2 minutes of full income. lantern: a guaranteed relic find in that biome.
  // buyer: a big buyer pays ×3 for ore for 30 s.
  const EVENTS = {
    vein: { name: 'Ore Vein', life: 14 },
    lantern: { name: 'Lucky Lantern', life: 12 },
    buyer: { name: 'Big Buyer', life: 15 },
  };
  // Which event spawns, given a roll in [0,1). Shared by the page and the simulator.
  function rollEventType(s, r) {
    if (r < 0.28 && s.wh.foreman) return 'buyer';
    if (r < 0.36 && s.shafts.some(x => x.foreman)) return 'lantern';
    return 'vein';
  }
  const EVENT_FIRST = [50, 90], EVENT_GAP = [90, 210];
  function catchEvent(s, ev, rnd) {
    s.stats.events = (s.stats.events || 0) + 1;
    if (ev.type === 'vein') {
      const v = Math.max(potentialIncome(s) * 120, tapValue(s) * 30);
      earn(s, v);
      return { cash: v };
    }
    if (ev.type === 'lantern') {
      const b = biomeOf(ev.shaft);
      const g = grantRelic(s, b, rnd);
      if (g) return { relic: g };
      const v = potentialIncome(s) * 180; earn(s, v); return { cash: v };
    }
    s.boost = { t: 30, mult: 3 };
    return { boost: 3 };
  }

  // --- Contracts: timed orders from buyers, active play only (the page and the sim tick them; offline time doesn't count). ---
  // One at a time: an offer waits CONTRACT_OFFER s; accepted, it runs its own timer. Reward = seconds of income at offer time.
  const CONTRACT_FIRST = 150, CONTRACT_GAP = [240, 420], CONTRACT_OFFER = 90;
  const CONTRACT_KINDS = {
    level: { time: 240, pay: 45 },  // raise one shaft by a few levels
    stage: { time: 240, pay: 45 },  // raise the elevator or warehouse
    earn: { time: 240, pay: 40 },   // earn a sum within the time
    dig: { time: 60, pay: 30 },     // dig by hand N times
    open: { time: 300, pay: 60 },   // retired (old saves may still hold one)
  };
  function contractEligible(s) { return s.shafts.length >= 3 && s.wh.foreman && s.lift.foreman; }
  // levels needed so the upgrades cost about `secs` seconds of income
  function levelsFor(s, what, i, secs) {
    const budget = potentialIncome(s) * secs;
    let k = 1; while (k < 25 && multiCost(s, what, i, k + 1) <= budget) k++;
    return Math.max(2, k);
  }
  function makeContract(s, rnd) {
    rnd = rnd || Math.random;
    const inc = potentialIncome(s), n = s.shafts.length;
    const kinds = ['level', 'level', 'stage', 'earn', 'dig'];
    // no "open the next shaft" contract: pushing players to open early shortened the arc by ~40% in the sim
    const kind = kinds[Math.floor(rnd() * kinds.length)];
    const K = CONTRACT_KINDS[kind];
    const c = { kind, time: K.time, left: K.time, offer: CONTRACT_OFFER, accepted: false, reward: Math.max(200, inc * K.pay), base: 0, target: 0, i: 0 };
    if (kind === 'level') { c.i = Math.floor(rnd() * n); c.target = s.shafts[c.i].level + levelsFor(s, 'shaft', c.i, 30); }
    else if (kind === 'stage') { const b = bottleneck(s); c.i = b === 'wh' ? 'wh' : b === 'lift' ? 'lift' : (rnd() < 0.5 ? 'lift' : 'wh'); c.target = s[c.i].level + levelsFor(s, c.i, 0, 30); }
    else if (kind === 'earn') c.target = inc * 240 * 1.2;
    else if (kind === 'dig') c.target = 40;
    else c.target = n + 1;
    return c;
  }
  function contractProgress(s, c) {
    c = c || s.contract; if (!c) return [0, 1];
    if (c.kind === 'level') return [s.shafts[c.i] ? s.shafts[c.i].level : 0, c.target];
    if (c.kind === 'stage') return [s[c.i].level, c.target];
    if (c.kind === 'earn') return [c.accepted ? s.runEarned - c.base : 0, c.target];
    if (c.kind === 'dig') return [c.accepted ? s.stats.taps - c.base : 0, c.target];
    return [s.shafts.length, c.target];
  }
  function acceptContract(s) {
    const c = s.contract; if (!c || c.accepted) return false;
    c.accepted = true; c.left = c.time;
    if (c.kind === 'earn') c.base = s.runEarned;
    if (c.kind === 'dig') c.base = s.stats.taps;
    return true;
  }
  function skipContract(s, rnd) { s.contract = null; s.contractWait = CONTRACT_GAP[0] + (rnd || Math.random)() * (CONTRACT_GAP[1] - CONTRACT_GAP[0]); }
  // Advance contracts by dt seconds of active play. Returns {offer}, {done, reward}, {failed}, {expired} or null.
  function tickContract(s, dt, rnd) {
    const c = s.contract;
    if (!c) {
      if (!contractEligible(s)) return null;
      s.contractWait -= dt;
      if (s.contractWait > 0) return null;
      s.contract = makeContract(s, rnd);
      return { offer: s.contract };
    }
    if (!c.accepted) {
      c.offer -= dt;
      if (c.offer <= 0) { skipContract(s, rnd); return { expired: c }; }
      return null;
    }
    const [cur, tgt] = contractProgress(s, c);
    if (cur >= tgt) {
      earn(s, c.reward);
      s.stats.contracts = (s.stats.contracts || 0) + 1;
      skipContract(s, rnd);
      return { done: c, reward: c.reward };
    }
    c.left -= dt;
    if (c.left <= 0) { skipContract(s, rnd); s.stats.contractsFailed = (s.stats.contractsFailed || 0) + 1; return { failed: c }; }
    return null;
  }

  // --- Prestige: sell the mine for deeds. Each deed: +10% everything, forever. ---
  const DEED_BONUS = 0.10;
  function deedsFor(totalEarned) { const x = Math.log10(Math.max(1, totalEarned)) - BAL.DEED_LOG0; return x <= 0 ? 0 : Math.floor(BAL.DEED_K * x * x); }
  const PRESTIGE_MIN_SHAFT = 8; // need 8 shafts opened to sell

  // --- Achievements ---
  const ACH = [
    { id: 'dig1', name: 'First Swing', desc: 'Dig by hand once', test: s => s.stats.taps >= 1 },
    { id: 'shaft1', name: 'Breaking Ground', desc: 'Open your first shaft', test: s => s.shafts.length >= 1 },
    { id: 'foreman1', name: 'Middle Management', desc: 'Hire a foreman', test: s => countForemen(s) >= 1 },
    { id: 'auto', name: 'Runs Itself', desc: 'Automate the shaft, elevator and warehouse', test: s => s.lift.foreman && s.wh.foreman && s.shafts.length > 0 && s.shafts[0].foreman },
    { id: 'shaft5', name: 'Below the Roots', desc: 'Open shaft 5', test: s => s.shafts.length >= 5 },
    { id: 'granite', name: 'Hard Rock', desc: 'Reach the Granite Deep', test: s => s.shafts.length >= 6 },
    { id: 'crystal', name: 'It Glows', desc: 'Reach the Crystal Caves', test: s => s.shafts.length >= 11 },
    { id: 'magma', name: 'Hot Work', desc: 'Reach the Magma Depths', test: s => s.shafts.length >= 16 },
    { id: 'ruins', name: 'Who Built This?', desc: 'Reach the Ancient Ruins', test: s => s.shafts.length >= 21 },
    { id: 'core', name: 'Journey to the Middle', desc: 'Reach the Core', test: s => s.shafts.length >= 26 },
    { id: 'bottom', name: 'Rock Bottom', desc: 'Open 30 shafts', test: s => s.shafts.length >= 30 },
    { id: 'starfall', name: 'Under the Bottom', desc: 'Reach Starfall Hollow', test: s => s.shafts.length >= 31 },
    { id: 'deepest', name: 'Deepest Mine Alive', desc: 'Open all 35 shafts', test: s => s.shafts.length >= 35 },
    { id: 'k', name: 'Pocket Change', desc: 'Earn 1K in one mine', test: s => s.runEarned >= 1e3 },
    { id: 'm', name: 'Millionaire', desc: 'Earn 1M in one mine', test: s => s.runEarned >= 1e6 },
    { id: 'b', name: 'Ore Baron', desc: 'Earn 1B in one mine', test: s => s.runEarned >= 1e9 },
    { id: 't', name: 'Tycoon', desc: 'Earn 1T in one mine', test: s => s.runEarned >= 1e12 },
    { id: 'qa', name: 'Bottomless', desc: 'Earn 1Qa in one mine', test: s => s.runEarned >= 1e15 },
    { id: 'lv100', name: 'Centurion', desc: 'Get any shaft to level 100', test: s => s.shafts.some(x => x.level >= 100) },
    { id: 'lift100', name: 'Express Elevator', desc: 'Elevator level 100', test: s => s.lift.level >= 100 },
    { id: 'wh100', name: 'Logistics', desc: 'Warehouse level 100', test: s => s.wh.level >= 100 },
    { id: 'taps1k', name: 'Blistered', desc: 'Dig by hand 1,000 times', test: s => s.stats.taps >= 1000 },
    { id: 'offline', name: 'Night Shift', desc: 'Collect offline earnings', test: s => s.stats.offlineCollects >= 1 },
    { id: 'shop10', name: 'Well Equipped', desc: 'Buy 10 shop upgrades', test: s => Object.keys(s.shop).length >= 10 },
    { id: 'prestige1', name: 'Sold!', desc: 'Sell a mine', test: s => s.prestiges >= 1 },
    { id: 'prestige5', name: 'Serial Founder', desc: 'Sell 5 mines', test: s => s.prestiges >= 5 },
    { id: 'deeds100', name: 'Deed Hoarder', desc: 'Hold 100 deeds', test: s => s.deeds >= 100 },
    { id: 'relic1', name: 'Finders Keepers', desc: 'Find a relic', test: s => relicTiers(s) >= 1 },
    { id: 'relic9', name: 'Curator', desc: 'Own 9 different relics', test: s => Object.keys(s.relics).length >= 9 },
    { id: 'relic18', name: 'Museum of the Deep', desc: 'Own 18 different relics', test: s => Object.keys(s.relics).length >= 18 },
    { id: 'relic21', name: 'Every Last One', desc: 'Own all 21 Home Valley relics', test: s => RELIC_LIST.every(r => s.relics[r.id]) },
    { id: 'relicmax', name: 'Polished', desc: 'Raise a relic to tier 5', test: s => Object.keys(s.relics).some(k => s.relics[k] >= RELIC_MAX) },
    { id: 'events10', name: 'Opportunist', desc: 'Catch 10 mine events', test: s => (s.stats.events || 0) >= 10 },
    { id: 'events50', name: 'Eagle Eye', desc: 'Catch 50 mine events', test: s => (s.stats.events || 0) >= 50 },
    { id: 'contract1', name: 'Signed', desc: 'Complete a contract', test: s => (s.stats.contracts || 0) >= 1 },
    { id: 'contract25', name: 'Reliable Supplier', desc: 'Complete 25 contracts', test: s => (s.stats.contracts || 0) >= 25 },
    { id: 'contract100', name: 'Company of Record', desc: 'Complete 100 contracts', test: s => (s.stats.contracts || 0) >= 100 },
    { id: 'wing1', name: 'Grand Opening', desc: 'Open a museum wing', test: s => wingCount(s) >= 1 },
    { id: 'wing4', name: 'Guided Tours', desc: 'Open 4 museum wings', test: s => wingCount(s) >= 4 },
    { id: 'wing7', name: 'The Whole Collection', desc: 'Open all 7 Home Valley wings', test: s => wingCount(s, 0) >= 7 },
    { id: 'exp1', name: 'Base Camp', desc: 'Bring back an expedition', test: s => (s.stats.exps || 0) >= 1 },
    { id: 'exp10', name: 'Trailblazer', desc: 'Bring back 10 expeditions', test: s => (s.stats.exps || 0) >= 10 },
    { site: 1, id: 'frelic', name: 'Snowed In', desc: 'Own all 21 Frostpeak relics', test: s => FROST_RELIC_LIST.every(r => s.relics[r.id]) },
    { site: 1, id: 'icehall', name: 'Ice Hall', desc: 'Open all 7 Frostpeak wings', test: s => wingCount(s, 1) >= 7 },
    { site: 1, id: 'site2', name: 'Cold Start', desc: 'Open a shaft at Frostpeak', test: s => s.site === 1 && s.shafts.length >= 1 },
    { site: 1, id: 'frost30', name: 'Deep Freeze', desc: 'Sell a mine at Frostpeak', test: s => (s.stats.frostSales || 0) >= 1 }, // id kept from layer 11 (was: 30 shafts at Frostpeak)
    { id: 'relicall', name: 'Collector Supreme', desc: 'Every Home Valley relic at tier 5', test: s => RELIC_LIST.every(r => (s.relics[r.id] || 0) >= RELIC_MAX) },
  ];

  // Depth achievements read in the current site's words: Frostpeak names its own bands.
  const FROST_ACH = { granite: 'Thin Ice', crystal: 'Under the Lake', magma: 'Letting Off Steam', ruins: 'Mammoth Find', core: 'Cold Heart', starfall: 'Northern Lights', bottom: 'Frozen Solid', deepest: 'Glacier Floor', shaft5: 'Below the Snowline' };
  const BAND_ACH = { granite: 1, crystal: 2, magma: 3, ruins: 4, core: 5, starfall: 6 };
  const atFrost = () => BIOMES[0].id === 'snowcap';
  for (const a of ACH) {
    if (!FROST_ACH[a.id]) continue;
    const homeName = a.name, homeDesc = a.desc, band = BAND_ACH[a.id];
    delete a.name; delete a.desc;
    Object.defineProperty(a, 'name', { enumerable: true, get: () => atFrost() ? FROST_ACH[a.id] : homeName });
    Object.defineProperty(a, 'desc', { enumerable: true, get: () => band != null ? 'Reach ' + (atFrost() ? '' : 'the ') + BIOMES[band].name : homeDesc });
  }

  function countForemen(s) {
    return (s.lift.foreman ? 1 : 0) + (s.wh.foreman ? 1 : 0) + s.shafts.filter(x => x.foreman).length;
  }

  // --- State ---
  function newRun(s) {
    s.cash = 0;
    s.runEarned = 0;
    s.shafts = []; // {level, stash, foreman, work}
    s.lift = { level: 1, foreman: false, work: 0 };
    s.wh = { level: 1, foreman: false, work: 0 };
    s.surface = 0;
    s.shop = {};
    s.digProgress = 0;
    s.runTime = 0;
    s.contract = null; // a run's contracts point at its shafts, so selling clears them
    s.contractWait = CONTRACT_FIRST;
    return s;
  }

  function newState(now) {
    const s = {
      v: SAVE_VERSION,
      deeds: 0,
      prestiges: 0,
      totalEarned: 0, // across all runs (for deeds)
      ach: {},
      stats: { taps: 0, offlineCollects: 0, playTime: 0, bestShafts: 0, siteBest: { 0: 0, 1: 0 }, relicFinds: 0, events: 0, contracts: 0, contractsFailed: 0 },
      relics: {},
      site: 0, nextSite: 0, // current mine site, and the one the next mine opens at
      exp: null, // expedition out: {kind, b, site, t, paid}
      wings: {}, // museum wings opened, by biome index (kept through selling)
      lastSeen: now || 0,
      settings: { muted: false },
    };
    applySite(s);
    return newRun(s);
  }

  function migrate(raw, now) {
    if (!raw || typeof raw !== 'object') return newState(now);
    const s = newState(now);
    for (const k of Object.keys(s)) if (raw[k] !== undefined) s[k] = raw[k];
    s.stats = Object.assign(newState(now).stats, raw.stats || {});
    s.settings = Object.assign({ muted: false }, raw.settings || {});
    s.lift = Object.assign({ level: 1, foreman: false, work: 0 }, raw.lift || {});
    s.wh = Object.assign({ level: 1, foreman: false, work: 0 }, raw.wh || {});
    s.shafts = (raw.shafts || []).map(x => Object.assign({ level: 1, stash: 0, foreman: false, work: 0 }, x));
    const c = s.contract;
    if (c && (typeof c !== 'object' || !CONTRACT_KINDS[c.kind] || (c.kind === 'level' && !s.shafts[c.i]))) s.contract = null;
    if (typeof s.contractWait !== 'number' || !isFinite(s.contractWait)) s.contractWait = CONTRACT_FIRST;
    if (!s.wings || typeof s.wings !== 'object') s.wings = {};
    const e = s.exp;
    if (e && (typeof e !== 'object' || !EXPS[e.kind] || !isFinite(e.t) || !(e.b >= 0 && e.b < 7) || (e.site !== 0 && e.site !== 1))) s.exp = null;
    if (s.exp === undefined) s.exp = null;
    if (!SITES[s.site]) s.site = 0;
    if (!SITES[s.nextSite]) s.nextSite = 0;
    // deepest shaft per mine (added layer 20); older saves only kept one number for both
    const sb = raw.stats && raw.stats.siteBest;
    if (!sb || typeof sb !== 'object') s.stats.siteBest = { 0: s.stats.bestShafts, 1: s.site === 1 ? s.shafts.length : 0 };
    else s.stats.siteBest = { 0: +sb[0] || 0, 1: +sb[1] || 0 };
    s.stats.siteBest[s.site] = Math.max(s.stats.siteBest[s.site] || 0, s.shafts.length);
    applySite(s);
    s.v = SAVE_VERSION;
    return s;
  }

  // --- Multipliers ---
  function shopMult(s, kind) {
    let m = 1;
    for (const u of SHOP) if (u.kind === kind && s.shop[u.id]) m *= u.mult;
    return m;
  }
  function deedMult(s) { return 1 + DEED_BONUS * s.deeds; }
  function offlineCapHours(s) {
    let h = 4;
    for (const u of SHOP) if (u.kind === 'offline' && s.shop[u.id]) h = Math.max(h, u.hours);
    return h;
  }

  function shaftRateS(s, i) { return shaftRate(i, s.shafts[i].level) * shopMult(s, 'mine') * siteOf(s).mine; }
  function liftRateS(s) { return liftRate(s.lift.level) * shopMult(s, 'lift') * siteOf(s).haul; }
  function whRateS(s) { return whRate(s.wh.level) * shopMult(s, 'wh') * siteOf(s).haul; }
  function boostMult(s) { return s.boost && s.boost.t > 0 ? s.boost.mult : 1; }
  function sellMult(s) { return shopMult(s, 'sell') * deedMult(s) * relicMult(s) * wingMult(s) * boostMult(s); }
  function totalMineRate(s) { let t = 0; for (let i = 0; i < s.shafts.length; i++) t += shaftRateS(s, i); return t; }

  // Hand-dig value: grows with your mine so tapping stays relevant early.
  function tapValue(s) {
    const base = 1 + 0.05 * totalMineRate(s);
    return base * shopMult(s, 'tap') * deedMult(s);
  }

  // Steady-state income (value/s) if every stage were running.
  function potentialIncome(s) {
    return Math.min(totalMineRate(s), liftRateS(s), whRateS(s)) * sellMult(s);
  }
  // Income from automated stages only (used for offline earnings).
  function automatedIncome(s) {
    let mine = 0;
    for (let i = 0; i < s.shafts.length; i++) if (s.shafts[i].foreman) mine += shaftRateS(s, i);
    const lift = s.lift.foreman ? liftRateS(s) : 0;
    const wh = s.wh.foreman ? whRateS(s) : 0;
    return Math.min(mine, lift, wh) * sellMult(s);
  }
  function bottleneck(s) {
    const m = totalMineRate(s), l = liftRateS(s), w = whRateS(s);
    const lo = Math.min(m, l, w);
    if (lo === m) return 'mine';
    if (lo === l) return 'lift';
    return 'wh';
  }

  // --- Actions ---
  const CYCLE = { shaft: 5, lift: 5, wh: 5 }; // seconds a manual tap keeps a stage working

  function earn(s, amt) { s.cash += amt; s.runEarned += amt; s.totalEarned += amt; }

  function tapDig(s) {
    const v = tapValue(s);
    earn(s, v);
    s.stats.taps++;
    s.digProgress = (s.digProgress + 1) % 10;
    return v;
  }
  function kick(stage, cycle) { if (!stage.foreman && stage.work < 0.5) stage.work = cycle; }
  function tapShaft(s, i) { if (s.shafts[i]) kick(s.shafts[i], CYCLE.shaft); }
  function tapLift(s) { kick(s.lift, CYCLE.lift); }
  function tapWh(s) { kick(s.wh, CYCLE.wh); }

  function canOpenShaft(s) { return s.shafts.length < NSHAFTS && s.cash >= shaftUnlockCost(s.shafts.length); }
  function openShaft(s) {
    if (!canOpenShaft(s)) return false;
    s.cash -= shaftUnlockCost(s.shafts.length);
    s.shafts.push({ level: 1, stash: 0, foreman: false, work: 0 });
    s.stats.bestShafts = Math.max(s.stats.bestShafts, s.shafts.length);
    const sb = s.stats.siteBest || (s.stats.siteBest = {});
    sb[s.site] = Math.max(sb[s.site] || 0, s.shafts.length);
    return true;
  }
  function upgradeCost(s, what, i) {
    if (what === 'shaft') return shaftUpCost(i, s.shafts[i].level);
    if (what === 'lift') return liftUpCost(s.lift.level);
    return whUpCost(s.wh.level);
  }
  function multiCost(s, what, i, n) {
    let L = what === 'shaft' ? s.shafts[i].level : what === 'lift' ? s.lift.level : s.wh.level;
    let t = 0;
    for (let k = 0; k < n; k++) {
      t += what === 'shaft' ? shaftUpCost(i, L + k) : what === 'lift' ? liftUpCost(L + k) : whUpCost(L + k);
    }
    return t;
  }
  function maxAffordable(s, what, i) {
    let L = what === 'shaft' ? s.shafts[i].level : what === 'lift' ? s.lift.level : s.wh.level;
    let cash = s.cash, n = 0;
    while (n < 1000) {
      const c = what === 'shaft' ? shaftUpCost(i, L + n) : what === 'lift' ? liftUpCost(L + n) : whUpCost(L + n);
      if (c > cash) break;
      cash -= c; n++;
    }
    return n;
  }
  function upgrade(s, what, i, n) {
    n = n || 1;
    const c = multiCost(s, what, i, n);
    if (c > s.cash) return false;
    s.cash -= c;
    if (what === 'shaft') s.shafts[i].level += n;
    else if (what === 'lift') s.lift.level += n;
    else s.wh.level += n;
    return true;
  }
  function foremanCost(s, what, i) {
    if (what === 'shaft') return shaftForemanCost(i);
    if (what === 'lift') return LIFT_FOREMAN;
    return WH_FOREMAN;
  }
  function hireForeman(s, what, i) {
    const st = what === 'shaft' ? s.shafts[i] : what === 'lift' ? s.lift : s.wh;
    if (!st || st.foreman) return false;
    const c = foremanCost(s, what, i);
    if (s.cash < c) return false;
    s.cash -= c;
    st.foreman = true;
    return true;
  }
  function buyShop(s, id) {
    const u = SHOP.find(x => x.id === id);
    if (!u || s.shop[id] || s.shafts.length < u.at || s.cash < shopCost(u)) return false;
    s.cash -= shopCost(u);
    s.shop[id] = 1;
    return true;
  }
  function startPurse(s) { return s.deeds > 0 ? 400 * deedMult(s) : 0; }
  function canPrestige(s) { return s.shafts.length >= PRESTIGE_MIN_SHAFT && deedsFor(s.totalEarned) > s.deeds; }
  function prestigeGain(s) { return Math.max(0, deedsFor(s.totalEarned) - s.deeds); }
  function prestige(s) {
    if (!canPrestige(s)) return 0;
    const g = prestigeGain(s);
    s.deeds += g;
    s.prestiges++;
    if (s.site === 1) s.stats.frostSales = (s.stats.frostSales || 0) + 1;
    s.site = siteOpen(s, s.nextSite) ? s.nextSite : 0;
    applySite(s);
    newRun(s);
    s.cash = startPurse(s);
    return g;
  }

  // --- Simulation step ---
  // Flow: shafts → their stash → elevator → surface pile → warehouse → cash.
  function step(s, dt, rnd) {
    s.runTime += dt;
    if (s.boost && s.boost.t > 0) s.boost.t = Math.max(0, s.boost.t - dt);
    s.stats.playTime += dt;
    const mineMult = shopMult(s, 'mine');
    for (let i = 0; i < s.shafts.length; i++) {
      const sh = s.shafts[i];
      const working = sh.foreman || sh.work > 0;
      if (working) sh.stash += shaftRate(i, sh.level) * mineMult * siteOf(s).mine * dt;
      if (!sh.foreman && sh.work > 0) sh.work = Math.max(0, sh.work - dt);
    }
    const liftWorking = s.lift.foreman || s.lift.work > 0;
    if (liftWorking) {
      let cap = liftRateS(s) * dt;
      // Elevator collects from the top shaft down.
      for (let i = 0; i < s.shafts.length && cap > 0; i++) {
        const take = Math.min(cap, s.shafts[i].stash);
        s.shafts[i].stash -= take;
        s.surface += take;
        cap -= take;
      }
      if (!s.lift.foreman) s.lift.work = Math.max(0, s.lift.work - dt);
    }
    const whWorking = s.wh.foreman || s.wh.work > 0;
    if (whWorking) {
      const take = Math.min(whRateS(s) * dt, s.surface);
      s.surface -= take;
      earn(s, take * sellMult(s));
      if (!s.wh.foreman) s.wh.work = Math.max(0, s.wh.work - dt);
    }
    return rollRelics(s, dt, rnd);
  }

  // Offline: automated income × elapsed (capped). Returns {earned, seconds}.
  function applyOffline(s, now) {
    const away = Math.max(0, (now - (s.lastSeen || now)) / 1000);
    s.lastSeen = now;
    if (away < 60) return { earned: 0, seconds: away, capped: false, exp: tickExp(s, away) };
    const cap = offlineCapHours(s) * 3600;
    const secs = Math.min(away, cap);
    const inc = automatedIncome(s);
    const earned = inc * secs;
    const exp = tickExp(s, away);
    if (earned > 0) { earn(s, earned); s.stats.offlineCollects++; }
    else if (away >= 300 && s.shafts.length) return { earned: 0, seconds: secs, away, capped: false, noAuto: true, exp };
    // Relics found while away: expected count per biome, capped at 3 per biome per return.
    const relics = [];
    for (const b of relicBiomes(s)) {
      const n = Math.min(3, Math.floor(secs / relicMean(s, b) + Math.random()));
      for (let k = 0; k < n; k++) { const g = grantRelic(s, b); if (g) relics.push(g); }
    }
    return { earned, seconds: secs, away, capped: away > cap, relics, exp };
  }

  function checkAch(s) {
    const got = [];
    for (const a of ACH) if (!s.ach[a.id] && a.test(s)) { s.ach[a.id] = 1; got.push(a); }
    return got;
  }

  // --- Number formatting ---
  const SUFFIX = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
  function fmt(n) {
    if (!isFinite(n)) return '∞';
    if (n < 0) return '-' + fmt(-n);
    if (n < 1000) return n < 10 && n % 1 ? n.toFixed(1) : Math.floor(n).toString();
    const e = Math.floor(Math.log10(n) / 3);
    let suf;
    if (e < SUFFIX.length) suf = SUFFIX[e];
    else { const k = e - SUFFIX.length; suf = String.fromCharCode(97 + Math.floor(k / 26)) + String.fromCharCode(97 + (k % 26)); }
    const v = n / Math.pow(1000, e);
    const t = v >= 99.95 ? v.toFixed(0) : v >= 9.995 ? v.toFixed(1) : v.toFixed(2);
    return t + suf;
  }
  function fmtTime(sec) {
    sec = Math.floor(sec);
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s2 = sec % 60;
    if (h) return h + 'h ' + m + 'm';
    if (m) return m + 'm ' + s2 + 's';
    return s2 + 's';
  }

  const api = {
    SAVE_VERSION, BAL, shopCost, BIOMES, ORES, NSHAFTS, SHOP, ACH, MILESTONES, CYCLE, PRESTIGE_MIN_SHAFT, DEED_BONUS,
    LIFT_FOREMAN, WH_FOREMAN,
    scale, biomeOf, milestoneMult, nextMilestone,
    shaftUnlockCost, shaftRate, shaftUpCost, shaftForemanCost, shaftWorkers,
    liftRate, liftUpCost, whRate, whUpCost,
    newState, newRun, migrate, shopMult, deedMult, offlineCapHours,
    SITES, SITE_UNLOCK, siteOf, siteOpen, siteBest, applySite,
    shaftRateS, liftRateS, whRateS, sellMult, totalMineRate, tapValue, potentialIncome, automatedIncome, bottleneck,
    tapDig, tapShaft, tapLift, tapWh, canOpenShaft, openShaft, upgradeCost, multiCost, maxAffordable, upgrade,
    foremanCost, hireForeman, buyShop, canPrestige, prestigeGain, startPurse, prestige, deedsFor, countForemen,
    step, applyOffline, EXPS, EXP_UNLOCK, expOpen, expCost, expReachable, startExp, tickExp, checkAch, RELICS, RELIC_LIST, FROST_RELICS, FROST_RELIC_LIST, ALL_RELICS, relicSet, relicById, wingKey, wingOpen, RELIC_MAX, RELIC_BONUS, RELIC_MEAN, relicTiers, relicMult, grantRelic, wingCost, wingCount, wingMult, wingReady, openWing, relicMean, biomeTiers, boostMult, catchEvent, EVENTS, rollEventType, EVENT_FIRST, EVENT_GAP, fmt, fmtTime,
    CONTRACT_KINDS, CONTRACT_FIRST, CONTRACT_GAP, CONTRACT_OFFER, contractEligible, makeContract, contractProgress, acceptContract, skipContract, tickContract,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DM = api;
})(typeof self !== 'undefined' ? self : this);
