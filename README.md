# Deep Mine

An idle mining game in the browser. Tap the rock to dig, open shafts that go ever deeper, and keep ore moving: miners fill each shaft's crate, the elevator carries ore to the surface, and the warehouse sells it. Any stage can become the bottleneck. Hire foremen to run stages on their own, buy shop upgrades, and sell the mine for deeds that boost every future mine.

- 35 shafts across seven biomes, each with its own rock, supports, lamps and life: Topsoil (roots, worms), Granite Deep (stalactites, drips), Crystal Caves (glowing clusters), Magma Depths (lava seams, embers), Ancient Ruins (glyph panels, torches), The Core (energy pulses), Starfall Hollow (a night sky in the rock)
- Offline earnings from automated stages (4h cap, raised by shop upgrades)
- 21 relics per site (3 per biome, 5 tiers each; Frostpeak has its own 21) found by automated shafts; they survive selling the mine
- A second mine site, Frostpeak: opens once you reach the Magma Depths and is chosen when you sell. 35 new ores in seven icy biomes (Snowcap, Blue Ice, Frozen Lake, Geyser Vents, Mammoth Tombs, Glacier Heart, Aurora Deep); shafts dig ×1.2 but the elevator and warehouse move ×0.6
- Expeditions (from 10 shafts): pay a few minutes of income to send a crew to a biome you have reached; a 15-minute Scouting Trip brings back 1 relic from it, a 1-hour Deep Expedition 3. Time away counts; one at a time
- A museum on the surface: find all three relics of a biome to open its wing (×1.05 ore sales each, kept forever); Frostpeak's relics fill a separate Ice Hall
- 47 achievements (depth ones use the current site's names; Frostpeak's four stay hidden until it opens), level milestones, prestige ("Sell the Mine")
- Plays in portrait and landscape on phones: on short landscape screens the mine is drawn at about 70% so three shaft rows fit, with one toast at a time and a close button that stays in view
- Mine events during play: Ore Vein (cash burst), Lucky Lantern (a relic), Big Buyer (ore sells ×3 for 30 s)
- Contracts during play: timed rush orders (raise a shaft, the elevator or the warehouse, earn a sum, dig by hand) that pay a bonus
- Tap the "Limit" chip to see which stage is the bottleneck and jump to it
- Works on phones (375×812 touch) and desktop. Keys: P pause, M mute.

Play: https://zach-shirley.github.io/deep-mine/

## Files
- `engine.js`: all game rules and balance (shared by the page and the simulator)
- `main.js`: rendering, input, UI, saving (`localStorage` key `deep-mine:save`)
- `sim/sim.js`: simulated player used to measure the long arc. `node sim/sim.js [hours] [checkSeconds] [tapsPerSec] [activeMinutes]`; set `CATCH=0.7` to simulate mine events caught 70% of the time while active, and `CT=1` to take every contract offered. The simulated player opens each new shaft as soon as it can afford it (`EAGER=0` for the older cautious buyer); it opens museum wings when ready (`NOWING=1` to skip them); `SITE=1` sells into Frostpeak once it opens; it sends an expedition to its least complete relic set whenever the price is under 30% of cash (`NOEXP=1` to skip, `EXPF` to change the share). Engaged player (`CATCH=0.7 CT=1 node sim/sim.js 24 60 1`): Core ~3h20, Starfall Hollow ~10-12h, all 35 shafts ~13-16h (Starfall shafts 32-35 cost ×6.6 each instead of ×13.2, `BAL.LATE`); `ALLSHAFTS=1` logs every shaft past 25. Idle check-in player (`CATCH=0.7 CT=1 node sim/sim.js 24 60 1 30`: 30 active minutes, then a check-in every 5 minutes that sends whatever expedition it can afford): Core ~9h, Starfall Hollow ~18-22h, shaft 32 within 24h. Choosing Frostpeak (`SITE=1`): its deepest biome at ~8h-9h45, all 35 shafts ~11h30.

All rights reserved; source is public to read.
