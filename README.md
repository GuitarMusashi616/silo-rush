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
  to load it, right-click it to add one item (on a phone: tap it, then **1**),
  or tick **Auto-feed** there to keep it topped up from storage.
  The ⇄ button sets which side each slot pulls from and where the output
  goes, so machines can feed each other. Hoppers push their stack to a side;
  Crates hold 32 stacks of one item for machines to pull from. Factories run
  3, 5 or 7 lanes at once. The small ⇧ next to a machine's name shows what
  the next version takes and upgrades it in place; drag a Basic, Advanced or
  Elite Factory Upgrade onto a Mekanism machine to turn it into a factory.
  Right-click a speed or energy upgrade to take it out.
- **Enchanting:** the Anvil applies books, repairs, and combines two of the
  same item: put one on, and use up the other from Storage.
- **Sound:** 🔊 mutes everything; pick a song or skip to the next one in the
  top bar.
- **Fight:** craft a Tier 1 Launcher, place it, arm it with a missile and
  fire. Launcher upgrades raise it to Tier 2 and 3 in place (⇧, or drag them on). A base holds four launchers, and each takes 30 s
  to reload. Incoming missiles stay unknown until they hit. Radar, anti-ballistic missiles, the EMP Tower and
  a forcefield keep you alive. The forcefield burns your stored power to absorb
  part of each hit, so expect a blackout afterwards.
- **Online:** 🌐 Online hosts or joins a 1v1 room. Public rooms are listed for
  everyone; private ones need the room code or invite link. Rooms have a chat,
  before, during and after the match. Reloading the page puts you back in.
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

## Online play

Free to run, with no server of our own. The only thing a service has to do is
pass short messages between browsers (the `Bus` interface in `src/net/bus.ts`).
Once a match starts, the players connect directly (WebRTC) when their networks
allow it, and stay on the service when not.

Pick the service with `VITE_NET_PROVIDERS`, in `.env.local` or as a repository
variable on GitHub (Settings → Secrets and variables → Actions → Variables).
Several, separated by commas, are used side by side.

| Provider | Needs | Free limits | Good for |
| --- | --- | --- | --- |
| `mqtt` (default) | nothing | Shared public brokers (EMQX, HiveMQ, Mosquitto), no guarantees | Starting out |
| `relay` | a Cloudflare account: `npm run relay:deploy`, then set `VITE_RELAY_URL` to the `https://…workers.dev` address it prints | 100,000 requests a day, with 20 messages counted as one | Something dependable |
| `supabase` | a Supabase project: `VITE_SUPABASE_URL`, `VITE_SUPABASE_KEY` (the anon / publishable key) | 200 connections, 100 messages a second, 2 million messages a month | If you use Supabase anyway |
| `local` | nothing | Tabs of one browser | Trying things out |

`?net=local` in the address overrides the choice for a test. `npm run relay`
runs the relay on your own machine (`VITE_RELAY_URL=ws://localhost:8787`).

To add a service, write a `Bus` in `src/net/providers/` and list it in
`src/net/config.ts`. It may lose, repeat or reorder messages.

- **Privacy:** what is said in a room is encrypted with a key made from its
  code, so a public broker cannot read it. The code of a *public* room is
  public. A direct connection shows each player's IP address to the other;
  `VITE_NET_DIRECT=off` prevents that.
- **Versions:** both players need the same build of the simulation. Rooms from
  another one show as "other version".
- **Cheating:** both browsers run the whole match and compare fingerprints, so
  editing your own inventory does not work. A modified client can still see
  the opponent's base or click very fast.

## Layout

- `src/data/`: items, recipes, machines, gathering zones, goals, balance.
  ICBM and Mekanism recipe shapes were read from the Voltz Classic mod jars.
  Anything marked `source: 'assumed'` is a guess to verify.
- `src/core/`: the deterministic simulation (integer math, seeded RNG, 20
  ticks per second). Every change goes through `applyAction()`, so an AI or a
  remote peer can drive it and matches can be replayed.
- `src/net/`: online play. `bus.ts` and `providers/` carry messages, `link.ts`
  makes them reliable, `room.ts` is the room, `lobby.ts` the public list and
  `duel.ts` keeps the two simulations in step while your own clicks show at once.
- `server/`: the optional relay for Cloudflare.
- `src/ui/`: Preact UI, item icons (generated SVG, no game textures) and the
  animation layer (`fx.ts`).

## Status

Done: gathering with tools and durability, crafting (2×2 / 3×3, by recipe or
by hand on the workbench), furnace and
Mekanism machines, factories, generators, energy cubes, brownouts, speed and
energy upgrades, per-slot auto-feed and side configuration, hoppers and
crates, biomes and village trades, synthesized sound and music, the Nether portal unlock,
the goal tree with next-step hints, the recipe book and crafting animations.

Combat: launchers with in-place tier upgrades (ranges 1,000 /
3,000 / 10,000 from ICBM.cfg), 28 missile types with their own effects,
real-time missile flight, radar (500 blocks), anti-ballistic missiles, the EMP
Tower (150 blocks, triggered by hand), the MFFS forcefield (paid for in stored power), and a scripted training
rival at four difficulties and three map distances.

Online: 1v1 rooms, public or private, with chat, rematches and reconnecting.

Next: an AI opponent that actually gathers and crafts, progression (campaign,
splits, daily seed).
