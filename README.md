# Silo Rush

**[▶ Play Silo Rush](https://guitarmusashi616.github.io/silo-rush/)**: runs in the browser, nothing to install.

A browser clicker/automation race inspired by Minecraft tech modpacks: gather
resources, climb the Mekanism-style power and ore-processing ladder, build
missile launchers, and flatten the rival's base before it flattens yours.

## How to play

- **Gather:** click the target (or hold **Space**) to mine, chop, hunt and
  fish. Keys **1–5** switch between gathering areas. Better tools reach
  better zones. New biomes (River, Village, Taiga, Desert, Jungle, Dark
  Forest) turn up by chance while you gather and stay found; a Compass in
  storage doubles the odds and a Map quadruples them. Villagers in a Village
  trade for emeralds.
- **Craft:** use the recipe book (starts on "Craftable now"), or craft by hand
  on the workbench: drag items from Storage into the 3×3 grid and press
  Craft. Click an ingredient in a recipe to jump to its recipe.
- **Machines:** place a furnace, then Mekanism machines and generators on the
  3-wide base grid (drag a machine's grip to move or swap it). Click a slot
  to load it, or tick **Auto-feed** there to keep it topped up from storage.
  The ⇄ button sets which side each slot pulls from and where the output
  goes, so machines can feed each other. Hoppers push their stack to a side;
  Crates hold 32 stacks of one item for machines to pull from. Factories run
  3, 5 or 7 lanes at once.
- **Sound:** 🔊 mutes everything; pick a song or skip to the next one in the
  top bar.
- **Fight:** assemble a launcher (platform, frame, control panel), arm it
  with a missile and fire. Radar, anti-ballistic missiles, the EMP Tower and
  a forcefield keep you alive.
- **Storage:** right-click an item to see what it is used in; drag it to the
  bin to throw it away (with undo).

Progress saves in your browser automatically.

## Run it

```powershell
npm install
npm run dev      # http://localhost:5173
npm test         # data validation + simulation tests
npm run build    # static build in dist/
```

Every push to `main` is tested, built and deployed to GitHub Pages by
`.github/workflows/deploy.yml`.

## Layout

- `src/data/`: items, recipes, machines, gathering zones, goals, balance.
  ICBM and Mekanism recipe shapes were read from the Voltz Classic mod jars.
  Anything marked `source: 'assumed'` is a guess to verify.
- `src/core/`: the deterministic simulation (integer math, seeded RNG, 20
  ticks per second). Every change goes through `applyAction()`, so an AI or a
  remote peer can drive it and matches can be replayed.
- `src/ui/`: Preact UI, item icons (generated SVG, no game textures) and the
  animation layer (`fx.ts`).

## Status

Done: gathering with tools and durability, crafting (2×2 / 3×3, by recipe or
by hand on the workbench), furnace and
Mekanism machines, factories, generators, energy cubes, brownouts, speed and
energy upgrades, per-slot auto-feed and side configuration, hoppers and
crates, biomes and village trades, synthesized sound and music, the Nether portal unlock,
the goal tree with next-step hints, the recipe book and crafting animations.

Combat: launchers assembled from platform + frame + panel (ranges 1,000 /
3,000 / 10,000 from ICBM.cfg), 27 missile types with their own effects,
real-time missile flight, radar (500 blocks), anti-ballistic missiles, the EMP
Tower (150 blocks), the MFFS forcefield (fortron), and a scripted training
rival at four difficulties and three map distances.

Next: an AI opponent that actually gathers and crafts, progression (campaign,
splits, daily seed), then peer-to-peer multiplayer.
