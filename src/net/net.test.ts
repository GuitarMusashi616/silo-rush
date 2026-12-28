import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Action } from '../core/game';
import type { GameEvent } from '../core/events';
import { BaseBus, MultiBus } from './bus';
import { Duel, isAction, MAX_LEAD, type DuelMessage } from './duel';
import { Link, type LinkPacket } from './link';
import { Browser } from './lobby';
import { packet, PacketReader } from './providers/mqtt';
import { CLAIM_MS, Room, type RoomTicket } from './room';
import { cleanCode, createSeal, isCode, newCode } from './seal';

/** Seeded, so a failure can be repeated. */
function dice(seed: number): () => number {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

describe('link', () => {
  it('delivers everything once and in order over a channel that loses, repeats and reorders', () => {
    const rnd = dice(1);
    let now = 1;
    const wire: Array<{ at: number; run: () => void }> = [];
    const got: number[] = [];
    const carry = (to: () => Link<number>) => (p: LinkPacket<number>) => {
      for (let i = rnd() < 0.3 ? 0 : rnd() < 0.2 ? 2 : 1; i > 0; i--) wire.push({ at: now + rnd() * 400, run: () => to().receive(p) });
    };
    const a: Link<number> = new Link(carry(() => b), () => {}, () => now);
    const b: Link<number> = new Link(carry(() => a), (n) => got.push(n), () => now);
    for (let i = 0; i < 4000; i++) {
      now += 50;
      if (i < 300) a.send(i);
      for (const w of wire.filter((x) => x.at <= now)) {
        wire.splice(wire.indexOf(w), 1);
        w.run();
      }
      a.tick();
      b.tick();
    }
    expect(got).toEqual(Array.from({ length: 300 }, (_, i) => i));
    wire.length = 0;
    now += 5000;
    a.tick();
    expect(wire).toHaveLength(0); // all acknowledged: nothing left to resend
  });
});

/** Two duels joined by a delayed, ordered channel, as Link provides. */
class Pair {
  now = 0;
  wire: Array<{ at: number; to: number; m: DuelMessage }> = [];
  duels: [Duel, Duel];
  events: [GameEvent[], GameEvent[]] = [[], []];
  constructor(public delay = 150, distance = 800) {
    this.duels = [0, 1].map((me) => new Duel(me, 42, distance, 1, this.sender(me))) as [Duel, Duel];
  }
  sender(me: number) {
    return (m: DuelMessage) => void this.wire.push({ at: this.now + this.delay, to: 1 - me, m: JSON.parse(JSON.stringify(m)) as DuelMessage });
  }
  step(ms = 50, only?: number) {
    this.now += ms;
    while (this.wire[0] && this.wire[0].at <= this.now) {
      const w = this.wire.shift()!;
      this.duels[w.to]!.receive(w.m);
    }
    for (const i of [0, 1]) if (only === undefined || only === i) this.events[i]!.push(...this.duels[i]!.advance(ms));
  }
  /** The part both have confirmed: let the messages land, then compare. */
  settle() {
    const snaps = this.duels.map((d) => d.snapshot());
    const [x, y] = snaps as [(typeof snaps)[0], (typeof snaps)[0]];
    const [behind, ahead] = x.tick <= y.tick ? [x, y] : [y, x];
    const a = Duel.fromSnapshot(behind, () => {});
    const b = Duel.fromSnapshot(ahead, () => {});
    return { a, b, behind, ahead };
  }
}

const confirmed = (d: Duel) => JSON.stringify((d as unknown as { confirmed: unknown }).confirmed);

function randomAction(rnd: () => number): Action {
  const pool: Action[] = [
    { t: 'click', ctx: 'woodcutting' },
    { t: 'click', ctx: 'mining' },
    { t: 'click', ctx: 'hunting' },
    { t: 'craft', recipe: 'planks', times: 2 },
    { t: 'trash', item: 'oak_log', n: 1 },
    { t: 'untrash' },
    { t: 'place', item: 'furnace' },
    { t: 'fire', uid: 1 },
  ];
  return pool[Math.floor(rnd() * pool.length)]!;
}

describe('duel', () => {
  it('shows my own actions at once and stays in step with the opponent', () => {
    const rnd = dice(7);
    const p = new Pair();
    for (let i = 0; i < 2000; i++) {
      for (const d of p.duels) if (rnd() < 0.5) d.act(randomAction(rnd));
      p.step(50);
    }
    expect(p.duels[0].view.players[0]!.stats.clicks).toBeGreaterThan(100);
    expect(p.duels.some((d) => d.drifted)).toBe(false);
    // Stop acting; after the messages land each sees the other's base as its owner does.
    for (let i = 0; i < 20; i++) p.step();
    for (const i of [0, 1]) {
      expect(p.duels[0].view.players[i]!.inv).toEqual(p.duels[1].view.players[i]!.inv);
      expect(p.duels[0].view.players[i]!.stats).toEqual(p.duels[1].view.players[i]!.stats);
    }
  });

  it('waits instead of running away from a silent opponent, then goes on', () => {
    const p = new Pair(100);
    for (let i = 0; i < 20; i++) p.step();
    for (let i = 0; i < 200; i++) p.step(50, 0);
    expect(p.duels[0].stalled).toBe(true);
    const at = p.duels[0].view.tick;
    expect(at).toBeLessThanOrEqual(20 + MAX_LEAD);
    expect(p.duels[0].act({ t: 'click', ctx: 'mining' })).toEqual([]);
    for (let i = 0; i < 200; i++) p.step();
    expect(p.duels[0].stalled).toBe(false);
    expect(p.duels[0].view.tick).toBeGreaterThan(at);
    expect(Math.abs(p.duels[0].view.tick - p.duels[1].view.tick)).toBeLessThan(8);
  });

  /** Put a loaded, powered launcher in both copies of a player's base. */
  function arm(p: Pair, side: number, missile: string) {
    for (const d of p.duels) {
      for (const m of [d.view, (d as unknown as { confirmed: Duel['view'] }).confirmed]) {
        const s = m.players[side]!;
        s.silos.push({ uid: 900, tier: 1, missile, cooldown: 0 });
        s.power = { ...s.power, stored: 1e6, capacity: 1e6 };
        s.machines.push(cube());
      }
    }
  }
  const cube = () => ({ uid: 901, item: 'basic_energy_cube', pos: 0, input: null, fuel: null, burnLeft: 0, burnTotal: 0, infuse: null, lanes: [], out: [], sides: {}, feeds: {}, speed: 0, energy: 0, status: 'idle' as const, charge: 0, made: 0 });

  it('both players see the same hit and agree on who won', () => {
    const p = new Pair();
    arm(p, 1, 'condensed_missile');
    for (const d of p.duels) for (const m of [d.view, (d as unknown as { confirmed: Duel['view'] }).confirmed]) m.players[0]!.base.hp = 50;
    expect(p.duels[1].act({ t: 'fire', uid: 900 })[0]).toMatchObject({ type: 'launched', side: 1 });
    for (let i = 0; i < 900; i++) p.step();
    for (const d of p.duels) expect(d.winner).toBe(1);
    for (const ev of p.events) {
      expect(ev.filter((e) => e.type === 'impact')).toHaveLength(1);
      expect(ev.filter((e) => e.type === 'gameOver')).toEqual([{ type: 'gameOver', winner: 1 }]);
      // The launch itself is not given away: that is what radar is for.
      expect(ev.some((e) => e.type === 'launched')).toBe(false);
    }
    expect(confirmed(p.duels[0])).toBe(confirmed(p.duels[1]));
    expect(p.duels[0].view.log.some((l) => l.side === 1 && l.text.includes('Victory'))).toBe(true);
  });

  it('a reloaded player picks the match up from a snapshot', () => {
    const rnd = dice(3);
    const p = new Pair();
    const play = (n: number) => {
      for (let i = 0; i < n; i++) {
        for (const d of p.duels) if (rnd() < 0.5) d.act(randomAction(rnd));
        p.step();
      }
    };
    play(300);
    p.wire = p.wire.filter((w) => w.to !== 1); // what was under way to the closed page is gone
    const snap = JSON.parse(JSON.stringify(p.duels[0].snapshot())) as Extract<DuelMessage, { k: 'snap' }>;
    p.duels[1] = Duel.fromSnapshot(snap, p.sender(1));
    expect(p.duels[1].me).toBe(1);
    play(1000);
    expect(p.duels.some((d) => d.drifted)).toBe(false);
    for (let i = 0; i < 20; i++) p.step();
    expect(p.duels[0].view.players[1]!.inv).toEqual(p.duels[1].view.players[1]!.inv);
  });

  it('notices when the two sides differ, and a snapshot repairs it', () => {
    const p = new Pair();
    for (let i = 0; i < 50; i++) p.step();
    (p.duels[1] as unknown as { confirmed: Duel['view'] }).confirmed.players[0]!.inv['diamond'] = 5;
    for (let i = 0; i < 400; i++) p.step();
    expect(p.duels[0].drifted).toBe(true);
    p.sender(0)(p.duels[0].snapshot());
    for (let i = 0; i < 500; i++) p.step();
    expect(p.duels.some((d) => d.drifted)).toBe(false);
    expect(p.duels[1].view.players[0]!.inv['diamond']).toBeUndefined();
  });

  it('turns away actions no honest game sends', () => {
    expect(isAction({ t: 'craft', recipe: 'planks', times: 1 })).toBe(true);
    expect(isAction({ t: 'shelf', uid: 3, delta: -1 })).toBe(true);
    expect(isAction({ t: 'enchant', uid: 1, option: 2, target: { kind: 'tool', slot: 'pickaxe' } })).toBe(true);
    expect(isAction({ t: 'equip', item: 'iron_sword', piece: -1 })).toBe(true);
    expect(isAction({ t: 'trash', item: 'dirt', n: -5 })).toBe(false);
    expect(isAction({ t: 'trash', item: '__proto__', n: 5 })).toBe(false);
    expect(isAction({ t: 'load', uid: 1, item: 'dirt', n: 0.5 })).toBe(false);
    expect(isAction(null)).toBe(false);
  });
});

/** A service in memory. */
class FakeHub {
  buses = new Set<FakeBus>();
  loss = 0;
  rnd = dice(9);
}
class FakeBus extends BaseBus {
  down = false;
  constructor(private hub: FakeHub) {
    super();
    this.status = 'open';
    hub.buses.add(this);
  }
  publish(topic: string, data: string) {
    if (this.down) return;
    for (const b of this.hub.buses) if (!b.down && this.hub.rnd() >= this.hub.loss) setTimeout(() => b.deliver(topic, data), 40);
  }
  protected join() {}
  protected part() {}
  close() {
    this.hub.buses.delete(this);
  }
}

describe('room', () => {
  let hub: FakeHub;
  let rooms: Room[];
  const busy = new Set<Promise<unknown>>();
  beforeEach(() => {
    for (const op of ['encrypt', 'decrypt'] as const) {
      const real = crypto.subtle[op].bind(crypto.subtle);
      vi.spyOn(crypto.subtle, op).mockImplementation((...args) => {
        const p = (real as (...a: unknown[]) => Promise<ArrayBuffer>)(...args);
        const done = p.catch(() => {}).then(() => void busy.delete(done));
        busy.add(done);
        return p;
      });
    }
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    hub = new FakeHub();
    rooms = [];
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const ticket = (host: boolean, id: string, isPublic = true): RoomTicket => ({ code: 'ABC234', host, id, name: id, settings: { public: isPublic, distance: 2500 } });
  async function open(t: RoomTicket, build = 'v1', bus = new FakeBus(hub)): Promise<Room> {
    const r = new Room(bus, t, build);
    rooms.push(r);
    await r.start();
    return r;
  }
  async function run(ms: number) {
    for (let t = 0; t < ms; t += 50) {
      for (const r of rooms) r.tick(50);
      await vi.advanceTimersByTimeAsync(50);
      // Encryption runs outside the fake clock: wait for what is under way.
      while (busy.size) {
        await Promise.all(busy);
        for (let i = 0; i < 10; i++) await Promise.resolve();
      }
    }
  }
  async function playing(): Promise<[Room, Room]> {
    const h = await open(ticket(true, 'Hana'));
    const g = await open(ticket(false, 'Gus'));
    await run(500);
    g.setReady(true);
    await run(300);
    h.startMatch();
    await run(1000);
    expect([h.phase, g.phase]).toEqual(['playing', 'playing']);
    return [h, g];
  }

  it('lists a public room until someone joins, and never a private one', async () => {
    const list = new Browser(new FakeBus(hub), () => {});
    const h = await open(ticket(true, 'Hana'));
    await run(1500);
    expect(list.rooms).toEqual([{ code: 'ABC234', name: 'Hana', distance: 2500, build: 'v1' }]);
    h.setSettings({ public: false, distance: 800 });
    await run(200);
    expect(list.rooms).toEqual([]);
    await run(5000);
    expect(list.rooms).toEqual([]);
    h.setSettings({ public: true, distance: 800 });
    await run(200);
    expect(list.rooms).toHaveLength(1);
    const g = await open(ticket(false, 'Gus'));
    await run(1500);
    expect(list.rooms).toEqual([]);
    g.leave();
    await run(500);
    expect(h.opponent).toBeNull();
    expect(list.rooms).toHaveLength(1);
    list.close();
  });

  it('seats two, refuses a third, other versions and wrong codes', async () => {
    const h = await open(ticket(true, 'Hana'));
    const old = await open(ticket(false, 'Olga'), 'v0');
    await run(500);
    expect(old.phase).toBe('closed');
    expect(old.closedWhy).toMatch(/version/);
    const g = await open(ticket(false, 'Gus'));
    await run(500);
    expect([h.opponent?.name, g.opponent?.name, g.settings.distance]).toEqual(['Gus', 'Hana', 2500]);
    const third = await open(ticket(false, 'Tess'));
    await run(500);
    expect(third.closedWhy).toMatch(/full/);
    const lost = await open({ ...ticket(false, 'Lou'), code: 'ZZZ999' });
    await run(17_000);
    expect(lost.closedWhy).toMatch(/No room/);
    expect(h.opponent?.name).toBe('Gus');
  });

  it('chats both ways over a bad connection', async () => {
    hub.loss = 0.4;
    const h = await open(ticket(true, 'Hana'));
    const g = await open(ticket(false, 'Gus'));
    await run(5000);
    for (let i = 0; i < 10; i++) (i % 2 ? h : g).say(`line ${i}`);
    h.say('x'.repeat(5000));
    await run(20_000);
    const heard = (r: Room) => r.chat.filter((c) => c.from === 'them').map((c) => c.text);
    expect(heard(h)).toEqual(['line 0', 'line 2', 'line 4', 'line 6', 'line 8']);
    expect(heard(g).slice(0, 5)).toEqual(['line 1', 'line 3', 'line 5', 'line 7', 'line 9']);
    expect(heard(g)[5]).toHaveLength(300);
  });

  it('starts only when the guest is ready, plays, and allows a rematch', async () => {
    const [h, g] = await playing();
    expect(g.duel!.view.distance).toBe(2500);
    g.duel!.act({ t: 'click', ctx: 'woodcutting' });
    await run(500);
    expect(h.duel!.view.players[1]!.stats.clicks).toBe(1);
    g.surrender();
    await run(500);
    expect(h.result).toEqual({ won: true, reason: 'surrender' });
    expect(h.canStart).toBe(false);
    g.setReady(true);
    await run(300);
    h.startMatch();
    await run(500);
    expect([h.phase, g.phase, g.result]).toEqual(['playing', 'playing', null]);
    expect(g.duel!.view.players[1]!.stats.clicks).toBe(0);
  });

  it.each([0, 1])('player %i can reload the page mid-match', async (who) => {
    const pair = await playing();
    const gone = pair[who]!;
    const stays = pair[1 - who]!;
    gone.duel!.act({ t: 'click', ctx: 'woodcutting' });
    await run(500);
    rooms = rooms.filter((r) => r !== gone);
    (gone as unknown as { phase: string }).phase = 'closed'; // the page is gone
    await run(2000);
    const back = await open(ticket(who === 0, who === 0 ? 'Hana' : 'Gus'));
    await run(4000);
    expect(back.phase).toBe('playing');
    expect(back.duel!.me).toBe(who);
    expect(back.duel!.view.players[who]!.stats.clicks).toBe(1);
    const before = stays.duel!.view.tick;
    back.say('back!');
    await run(2000);
    expect(stays.duel!.view.tick).toBeGreaterThan(before + 20);
    expect(stays.chat.at(-1)!.text).toBe('back!');
  });

  it('survives a dropped connection, and lets the other player claim after a while', async () => {
    const h = await open(ticket(true, 'Hana'));
    const bus = new FakeBus(hub);
    const g = await open(ticket(false, 'Gus'), 'v1', bus);
    await run(500);
    g.setReady(true);
    await run(300);
    h.startMatch();
    await run(500);
    bus.down = true;
    await run(10_000);
    expect(h.connected).toBe(false);
    h.claim(); // too early
    expect(h.phase).toBe('playing');
    bus.down = false;
    await run(4000);
    expect([h.connected, g.connected, h.phase]).toEqual([true, true, 'playing']);
    const t = h.duel!.view.tick;
    await run(1000);
    expect(h.duel!.view.tick).toBeGreaterThan(t + 10);
    bus.down = true;
    await run(CLAIM_MS + 1000);
    h.claim();
    expect(h.result).toEqual({ won: true, reason: 'lost' });
    bus.down = false;
    await run(3000);
    expect(g.result).toEqual({ won: false, reason: 'lost' });
    expect(h.opponent?.name).toBe('Gus'); // and they can play again
  });

  it('tells the other player at once when someone leaves', async () => {
    const [h, g] = await playing();
    h.leave();
    await run(500);
    expect(g.result).toEqual({ won: true, reason: 'left' });
    expect(g.phase).toBe('closed');
  });

  it('works through several services at once, even when one is down', async () => {
    const hub2 = new FakeHub();
    const two = () => {
      const dead = new FakeBus(hub);
      dead.down = true;
      return new MultiBus([dead, new FakeBus(hub2), new FakeBus(hub2)]);
    };
    const h = await open(ticket(true, 'Hana'), 'v1', two() as unknown as FakeBus);
    const g = await open(ticket(false, 'Gus'), 'v1', two() as unknown as FakeBus);
    await run(1000);
    g.say('hi');
    await run(500);
    expect(h.chat.filter((c) => c.text === 'hi')).toHaveLength(1);
  });
});

describe('codes and encryption', () => {
  it('makes codes people can type', () => {
    for (let i = 0; i < 50; i++) expect(isCode(newCode())).toBe(true);
    expect(cleanCode(' k7m-2pq ')).toBe('K7M2PQ');
    expect(isCode('ABC')).toBe(false);
  });

  it('only opens with the same code', async () => {
    const a = await createSeal('ABC234');
    const same = await createSeal('ABC234');
    const other = await createSeal('ABC235');
    const data = await a.seal('héllo 🚀');
    expect(data).not.toContain('llo');
    expect(await same.open(data)).toBe('héllo 🚀');
    expect(await other.open(data)).toBeNull();
    expect(await a.open('garbage!')).toBeNull();
    expect(same.topic).toBe(a.topic);
    expect(other.topic).not.toBe(a.topic);
  });
});

describe('mqtt packets', () => {
  it('survive being cut anywhere, with multi-byte lengths', () => {
    const body = Array.from({ length: 300 }, (_, i) => i & 255);
    const stream = [...packet(0x30, body), ...packet(0xd0), ...packet(0x30, [1, 2])];
    for (const size of [1, 7, 301, 1000]) {
      const r = new PacketReader();
      const got = [];
      for (let i = 0; i < stream.length; i += size) got.push(...r.push(Uint8Array.from(stream.slice(i, i + size))));
      expect(got.map((p) => [p.type, p.body.length])).toEqual([[0x30, 300], [0xd0, 0], [0x30, 2]]);
      expect([...got[0]!.body]).toEqual(body);
    }
  });
});
