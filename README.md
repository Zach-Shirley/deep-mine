# Deep Mine

An idle mining game in the browser. Tap the rock to dig, open shafts that go ever deeper, and keep ore moving: miners fill each shaft's crate, the elevator carries ore to the surface, and the warehouse sells it. Any stage can become the bottleneck. Hire foremen to run stages on their own, buy shop upgrades, and sell the mine for deeds that boost every future mine.

- 35 shafts across seven biomes: Topsoil, Granite Deep, Crystal Caves, Magma Depths, Ancient Ruins, The Core, Starfall Hollow
- Offline earnings from automated stages (4h cap, raised by shop upgrades)
- 21 relics (3 per biome, 5 tiers each) found by automated shafts; they survive selling the mine
- 35 achievements, level milestones, prestige ("Sell the Mine")
- Mine events during play: Ore Vein (cash burst), Lucky Lantern (a relic), Big Buyer (ore sells ×3 for 30 s)
- Contracts during play: timed rush orders (raise a shaft, the elevator or the warehouse, earn a sum, dig by hand) that pay a bonus
- Tap the "Limit" chip to see which stage is the bottleneck and jump to it
- Works on phones (375×812 touch) and desktop. Keys: P pause, M mute.

Play: https://zach-shirley.github.io/deep-mine/

## Files
- `engine.js`: all game rules and balance (shared by the page and the simulator)
- `main.js`: rendering, input, UI, saving (`localStorage` key `deep-mine:save`)
- `sim/sim.js`: simulated player used to measure the long arc. `node sim/sim.js [hours] [checkSeconds] [tapsPerSec] [activeMinutes]`; set `CATCH=0.7` to simulate mine events caught 70% of the time while active, and `CT=1` to take every contract offered. The simulated player opens each new shaft as soon as it can afford it (`EAGER=0` for the older cautious buyer). Engaged player (`CATCH=0.7 CT=1 node sim/sim.js 24 60 1`): Core ~3h, Starfall Hollow ~10h, all 35 shafts ~21-23h.

All rights reserved; source is public to read.
