// Connects the online part (src/net) to the page: opens and closes the service
// connection, keeps the room's clock running and remembers the room across reloads.
import type { Bus } from '../net/bus';
import { createBus, DIRECT, ICE_SERVERS } from '../net/config';
import { Direct } from '../net/direct';
import { Browser, shortText, type RoomAd } from '../net/lobby';
import { Room, type RoomSettings, type RoomTicket } from '../net/room';
import { cleanCode, isCode, newCode, randomId } from '../net/seal';
import type { GameStore } from './store';

declare const __SIM_VERSION__: string;
/** Fingerprint of the simulation's source: only equal ones stay in step. */
export const BUILD = __SIM_VERSION__;

const TICKET_KEY = 'silo-rush-room';
const NAME_KEY = 'silo-rush-name';
const TICK_MS = 50;

export class Online {
  error = '';
  /** A room code from an invite link. */
  invite = '';
  private bus: Bus | null = null;
  private browser: Browser | null = null;
  private stopTicker: (() => void) | null = null;

  constructor(private store: GameStore) {
    const code = cleanCode(new URLSearchParams(location.hash.slice(1)).get('join') ?? '');
    const ticket = readTicket();
    if (isCode(code)) {
      history.replaceState(null, '', location.pathname + location.search);
      if (code !== ticket?.code) this.invite = code;
    }
    if (ticket && !this.invite) this.enter(ticket);
  }

  get room(): Room | null {
    return this.store.room;
  }

  /** The app redraws whenever the store says so. */
  private changed = (): void => this.store.emit([]);

  private connect(): Bus | null {
    if (this.bus) return this.bus;
    try {
      this.bus = createBus();
      this.error = '';
      this.bus.onStatus(this.changed);
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
    }
    return this.bus;
  }

  get connected(): boolean {
    return this.bus?.status === 'open';
  }

  // ── The public list ──────────────────────────────────────────────────────

  get rooms(): RoomAd[] {
    return this.browser?.rooms ?? [];
  }

  browse(): void {
    const bus = this.connect();
    if (bus) this.browser ??= new Browser(bus, this.changed);
    this.changed();
  }

  stopBrowsing(): void {
    this.browser?.close();
    this.browser = null;
    this.hangUp();
  }

  // ── Rooms ────────────────────────────────────────────────────────────────

  get name(): string {
    try {
      return localStorage.getItem(NAME_KEY) ?? '';
    } catch {
      return '';
    }
  }

  set name(n: string) {
    try {
      localStorage.setItem(NAME_KEY, shortText(n, 20));
    } catch {
      // It just won't be remembered.
    }
  }

  host(name: string, settings: RoomSettings): void {
    this.name = name;
    this.enter({ code: newCode(), host: true, id: randomId(), name: shortText(name, 20) || 'Player', settings });
  }

  join(name: string, code: string): void {
    this.name = name;
    this.invite = '';
    this.enter({ code, host: false, id: randomId(), name: shortText(name, 20) || 'Player', settings: { public: false, distance: 800 } });
  }

  private enter(ticket: RoomTicket): void {
    const bus = this.connect();
    if (!bus) return this.changed();
    const direct =
      DIRECT && 'RTCPeerConnection' in globalThis
        ? (offer: boolean, ...on: [ConstructorParameters<typeof Direct>[2], ConstructorParameters<typeof Direct>[3], () => void]) => new Direct(offer, ICE_SERVERS, ...on)
        : null;
    const room = new Room(bus, ticket, BUILD, direct);
    this.store.room = room;
    room.subscribe(() => {
      if (room.phase === 'closed') writeTicket(null);
      this.changed();
    });
    writeTicket(ticket);
    let last = performance.now();
    this.stopTicker = startTicker(() => {
      const now = performance.now();
      const events = room.tick(now - last);
      last = now;
      if (room.phase === 'playing' || events.length) this.store.emit(events);
    });
    room.start().catch((err: unknown) => {
      this.error = err instanceof Error ? err.message : String(err);
      this.leave();
    });
    this.browser?.close();
    this.browser = null;
    this.changed();
  }

  /** Leave the room (or put away a closed one) and go back to the solo game. */
  leave(): void {
    const room = this.store.room;
    if (!room) return;
    if (room.phase !== 'closed') room.leave();
    writeTicket(null);
    this.stopTicker?.();
    this.stopTicker = null;
    this.store.room = null;
    this.hangUp();
    this.changed();
  }

  private hangUp(): void {
    // A moment later, so the goodbye gets out and quick changes reuse the connection.
    setTimeout(() => {
      if (this.store.room || this.browser) return;
      this.bus?.close();
      this.bus = null;
    }, 1500);
  }

  inviteLink(code: string): string {
    return `${location.origin}${location.pathname}${location.search}#join=${code}`;
  }
}

/** Timers in a background tab run once a second or less, except inside a worker. */
function startTicker(fn: () => void): () => void {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${TICK_MS})`], { type: 'text/javascript' }));
    const worker = new Worker(url);
    worker.onmessage = fn;
    return () => {
      worker.terminate();
      URL.revokeObjectURL(url);
    };
  } catch {
    const t = setInterval(fn, TICK_MS);
    return () => clearInterval(t);
  }
}

// sessionStorage: per tab, so a second tab is a second player.
function readTicket(): RoomTicket | null {
  try {
    const t = JSON.parse(sessionStorage.getItem(TICKET_KEY) ?? 'null') as RoomTicket | null;
    return t && isCode(t.code) && t.id ? t : null;
  } catch {
    return null;
  }
}

function writeTicket(t: RoomTicket | null): void {
  try {
    if (t) sessionStorage.setItem(TICKET_KEY, JSON.stringify(t));
    else sessionStorage.removeItem(TICKET_KEY);
  } catch {
    // Reloading will then leave the room.
  }
}
