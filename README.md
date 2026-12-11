# Silo Rush

A browser clicker/automation race inspired by Minecraft tech modpacks: gather
resources, climb the Mekanism-style power and ore-processing ladder, and be the
first to build a missile. Static site, made for GitHub Pages.

## Run it

```powershell
npm install
npm run dev      # http://localhost:5173
npm test         # data validation + simulation tests
npm run build    # static build in dist/
```

Pushing to `main` deploys to GitHub Pages through `.github/workflows/deploy.yml`
(set Settings → Pages → Source to "GitHub Actions").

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

Done: gathering with tools and durability, crafting (2×2 / 3×3), furnace and
Mekanism machines, factories, generators, energy cubes, brownouts, speed and
energy upgrades, auto-feed via the Logistical Sorter, the Nether portal unlock,
the goal tree with next-step hints, the recipe book and crafting animations.

Combat: launchers assembled from platform + frame + panel (ranges 1,000 /
3,000 / 10,000 from ICBM.cfg), 27 missile types with their own effects,
real-time missile flight, radar (500 blocks), anti-ballistic missiles, the EMP
Tower (150 blocks), the MFFS forcefield (fortron), and a scripted training
rival at four difficulties and three map distances.

Next: an AI opponent that actually gathers and crafts, progression (campaign,
splits, daily seed), then peer-to-peer multiplayer.
