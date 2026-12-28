// Online play: finding or hosting a room, the room itself, and the chat and
// connection state during a match.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { DISTANCES } from '../data/combat';
import { CHAT_MAX, CLAIM_MS, type Result, type Room } from '../net/room';
import { cleanCode, CODE_LENGTH, isCode } from '../net/seal';
import { DistancePicker, MatchStats, Modal } from './Dialogs';
import { fmt, fmtTime } from './format';
import { toast } from './fx';
import { BUILD, type Online } from './online';
import type { GameStore } from './store';

const distanceName = (blocks: number) => `${DISTANCES.find((d) => d.blocks === blocks)?.name ?? 'Custom'} · ${fmt(blocks)} blocks`;

export function OnlineDialog({ online, onClose }: { online: Online; onClose: () => void }) {
  const [tab, setTab] = useState<'join' | 'host'>('join');
  const [name, setName] = useState(online.name);
  return (
    <Modal label="Play online" onClose={onClose}>
      <h2>Play online</h2>
      <label class="field">
        <span>Your name</span>
        <input class="search" value={name} maxLength={20} placeholder="Player" autocomplete="off" onInput={(e) => setName(e.currentTarget.value)} />
      </label>
      <div class="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'join'} class={`tab ${tab === 'join' ? 'active' : ''}`} onClick={() => setTab('join')}>
          Join a room
        </button>
        <button role="tab" aria-selected={tab === 'host'} class={`tab ${tab === 'host' ? 'active' : ''}`} onClick={() => setTab('host')}>
          Host a room
        </button>
      </div>
      {online.error && (
        <p class="bad-text" role="alert">
          {online.error}
        </p>
      )}
      {tab === 'join' ? <JoinTab online={online} name={name} /> : <HostTab online={online} name={name} />}
      <div class="modal-actions">
        <button class="btn" onClick={onClose}>
          Back
        </button>
      </div>
    </Modal>
  );
}

function JoinTab({ online, name }: { online: Online; name: string }) {
  const [code, setCode] = useState(online.invite);
  useEffect(() => online.browse(), [online]);
  const rooms = [...online.rooms].sort((a, b) => Number(b.build === BUILD) - Number(a.build === BUILD) || (a.name < b.name ? -1 : 1));
  return (
    <>
      <form
        class="code-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (isCode(code)) online.join(name, code);
        }}
      >
        <label class="field">
          <span>Room code</span>
          <input
            class="search code-input"
            data-autofocus
            value={code}
            placeholder={'•'.repeat(CODE_LENGTH)}
            autocomplete="off"
            autocapitalize="characters"
            spellcheck={false}
            onInput={(e) => {
              const c = cleanCode(e.currentTarget.value);
              e.currentTarget.value = c;
              setCode(c);
            }}
          />
        </label>
        <button class="btn primary" type="submit" disabled={!isCode(code)}>
          Join
        </button>
      </form>
      <div class="sub">Public rooms</div>
      <ul class="room-list" aria-live="polite">
        {rooms.map((r) => (
          <li key={r.code}>
            <div>
              <b>{r.name}</b>
              <span class="muted tiny">{distanceName(r.distance)}</span>
            </div>
            {r.build === BUILD ? (
              <button class="btn small primary" aria-label={`Join ${r.name}'s room`} onClick={() => online.join(name, r.code)}>
                Join
              </button>
            ) : (
              <span class="muted tiny" title="You and the host need the same version of the game. Reload the page.">
                other version
              </span>
            )}
          </li>
        ))}
        {rooms.length === 0 && (
          <li class="muted small">{online.connected ? 'No public rooms right now. Host one and others will see it here.' : 'Connecting…'}</li>
        )}
      </ul>
    </>
  );
}

function VisibilityPicker({ value, onPick }: { value: boolean; onPick: (isPublic: boolean) => void }) {
  return (
    <>
      <div class="sub">Who can join</div>
      <div class="choice-grid">
        <button class={`choice ${value ? 'active' : ''}`} aria-pressed={value} onClick={() => onPick(true)}>
          <b>Public</b>
          <span class="muted tiny">Listed for everyone. First to join plays you.</span>
        </button>
        <button class={`choice ${value ? '' : 'active'}`} aria-pressed={!value} onClick={() => onPick(false)}>
          <b>Private</b>
          <span class="muted tiny">Only with the room code or invite link.</span>
        </button>
      </div>
    </>
  );
}

function HostTab({ online, name }: { online: Online; name: string }) {
  const [isPublic, setPublic] = useState(true);
  const [distance, setDistance] = useState(DISTANCES[0]!.blocks);
  return (
    <>
      <VisibilityPicker value={isPublic} onPick={setPublic} />
      <DistancePicker value={distance} onPick={setDistance} />
      <button class="btn primary wide" onClick={() => online.host(name, { public: isPublic, distance })}>
        Create room
      </button>
    </>
  );
}

export function RoomDialog({ online, room, onLeave }: { online: Online; room: Room; onLeave: () => void }) {
  if (room.phase === 'closed') {
    return (
      <Modal label="Room closed">
        <h2>Room closed</h2>
        <p>{room.closedWhy}</p>
        <div class="modal-actions">
          <button class="btn primary" onClick={onLeave}>
            Back
          </button>
        </div>
      </Modal>
    );
  }
  if (room.phase === 'joining') {
    return (
      <Modal label="Joining room">
        <h2>Joining room {room.code}</h2>
        <p class="muted" role="status">
          {online.connected ? 'Looking for the host…' : 'Connecting…'}
        </p>
        <div class="modal-actions">
          <button class="btn" onClick={onLeave}>
            Cancel
          </button>
        </div>
      </Modal>
    );
  }
  const foe = room.opponent;
  const { settings } = room;
  return (
    <Modal label={`Room ${room.code}`} class="room">
      <div class="room-head">
        <div>
          <span class="muted small">Room code</span>
          <b class="room-code">{room.code}</b>
        </div>
        <CopyButton label="Copy code" text={room.code} />
        <CopyButton label="Copy invite link" text={online.inviteLink(room.code)} />
      </div>
      {!online.connected && (
        <p class="bad-text small" role="status">
          Not connected. Trying again…
        </p>
      )}
      <div class="seats">
        <Seat name={room.ticket.name} note={`You${room.isHost ? ' · host' : ''}`} ready={!room.isHost && room.ready} />
        <span class="muted">vs</span>
        {foe ? (
          <Seat name={foe.name} note={room.connected ? (room.isHost ? 'Guest' : 'Host') : 'Not answering…'} ready={room.isHost && room.ready} />
        ) : (
          <div class="seat empty">
            <b>Waiting for an opponent</b>
            <span class="muted tiny">{settings.public ? 'Your room is on the public list.' : 'Send them the code or the link.'}</span>
          </div>
        )}
      </div>
      {room.isHost ? (
        <>
          <VisibilityPicker value={settings.public} onPick={(v) => room.setSettings({ ...settings, public: v })} />
          <DistancePicker value={settings.distance} onPick={(distance) => room.setSettings({ ...settings, distance })} />
        </>
      ) : (
        <p class="small">
          <span class="muted">Distance: </span>
          {distanceName(settings.distance)}
        </p>
      )}
      <ChatBox room={room} />
      <div class="modal-actions">
        <button class="btn" onClick={onLeave}>
          Leave room
        </button>
        {room.isHost ? (
          <button class="btn primary" disabled={!room.canStart} onClick={() => room.startMatch()}>
            {!foe ? 'Waiting for an opponent' : room.ready ? 'Start match' : `Waiting for ${foe.name} to be ready`}
          </button>
        ) : (
          <button class="btn primary" aria-pressed={room.ready} onClick={() => room.setReady(!room.ready)}>
            {room.ready ? 'Ready! Waiting for the host' : "I'm ready"}
          </button>
        )}
      </div>
    </Modal>
  );
}

function Seat({ name, note, ready }: { name: string; note: string; ready: boolean }) {
  return (
    <div class={`seat ${ready ? 'ready' : ''}`}>
      <b>{name}</b>
      <span class="muted tiny">{ready ? '✓ Ready' : note}</span>
    </div>
  );
}

function CopyButton({ label, text }: { label: string; text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      class="btn small"
      onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          },
          () => prompt(label, text),
        );
      }}
    >
      {done ? '✓ Copied' : label}
    </button>
  );
}

function ChatBox({ room, focus = false }: { room: Room; focus?: boolean }) {
  const [text, setText] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const last = room.chat[room.chat.length - 1]?.id;
  useLayoutEffect(() => {
    list.current?.scrollTo(0, list.current.scrollHeight);
  }, [last]);
  useEffect(() => {
    if (focus) input.current?.focus();
  }, [focus]);
  const foe = room.opponent?.name;
  return (
    <section class="chat" aria-label="Chat">
      <ol ref={list} aria-live="polite">
        {room.chat.map((c) => (
          <li key={c.id} class={`from-${c.from}`}>
            {c.from !== 'system' && <b>{c.from === 'me' ? 'You' : (foe ?? 'Opponent')}</b>} {c.text}
          </li>
        ))}
        {room.chat.length === 0 && <li class="from-system">The chat opens when someone joins.</li>}
      </ol>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          room.say(text);
          setText('');
        }}
      >
        <input
          ref={input}
          class="search"
          value={text}
          maxLength={CHAT_MAX}
          placeholder={foe ? `Message ${foe}` : 'Nobody here yet'}
          aria-label="Message"
          autocomplete="off"
          disabled={!foe}
          onInput={(e) => setText(e.currentTarget.value)}
        />
        <button class="btn small" type="submit" disabled={!foe || !text.trim()}>
          Send
        </button>
      </form>
    </section>
  );
}

/** Chat during a match: a button in the corner that opens the conversation. */
export function ChatDock({ room }: { room: Room }) {
  const [open, setOpen] = useState(false);
  const lines = room.chat.filter((c) => c.from === 'them');
  const last = lines[lines.length - 1];
  const [read, setRead] = useState(last?.id ?? 0);
  const told = useRef(last?.id ?? 0);
  const unread = lines.filter((c) => c.id > read).length;
  useEffect(() => {
    if (!last || last.id === told.current) return;
    told.current = last.id;
    if (open) setRead(last.id);
    else toast(`💬 ${room.opponent?.name ?? 'Opponent'}: ${last.text}`);
  }, [last?.id, open]);
  const toggle = () => {
    setRead(last?.id ?? 0);
    setOpen(!open);
  };
  return (
    <div class={`chat-dock ${open ? 'open' : ''}`} onKeyDown={(e) => {
      if (e.key !== 'Escape' || !open) return;
      e.stopPropagation();
      toggle();
    }}>
      {open && <ChatBox room={room} focus />}
      <button class="btn" aria-expanded={open} onClick={toggle}>
        {open ? 'Close chat' : '💬 Chat'}
        {unread > 0 && <span class="unread" aria-label={`${unread} unread`}>{unread}</span>}
      </button>
    </div>
  );
}

export function ConnectionBanner({ room }: { room: Room }) {
  if (room.phase !== 'playing') return null;
  const foe = room.opponent?.name ?? 'Your opponent';
  if (room.connected) {
    return room.duel!.stalled ? <div class="net-banner" role="status">Waiting for {foe}…</div> : null;
  }
  const left = Math.ceil((CLAIM_MS - room.goneFor) / 1000);
  return (
    <div class="net-banner lost" role="status">
      <span>{foe} is not answering. The match waits for them.</span>
      <button class="btn small primary" disabled={left > 0} onClick={() => room.claim()}>
        {left > 0 ? `Claim victory in ${left}s` : 'Claim victory'}
      </button>
    </div>
  );
}

function resultText({ won, reason }: Result, foe: string): string {
  switch (reason) {
    case 'destroyed':
      return won ? `You destroyed ${foe}'s base` : `${foe} destroyed your base`;
    case 'surrender':
      return won ? `${foe} surrendered` : 'You surrendered';
    case 'left':
      return `${foe} left the match`;
    case 'lost':
      return won ? `${foe} lost the connection` : `You were away too long and ${foe} claimed the match`;
  }
}

export function OnlineResultDialog({ store, room, onLeave }: { store: GameStore; room: Room; onLeave: () => void }) {
  const r = room.result!;
  const foe = store.rivalName ?? 'Opponent';
  const gone = room.phase === 'closed' || !room.opponent;
  return (
    <Modal label={r.won ? 'Victory' : 'Defeat'}>
      <h2 class={r.won ? 'victory' : 'defeat'}>{r.won ? '🏆 Victory' : '☠ Defeat'}</h2>
      <p>
        {resultText(r, foe)} at <b>{fmtTime(store.match.endedAt ?? store.match.tick)}</b>.
      </p>
      <MatchStats match={store.match} me={store.me} rival={foe} />
      {!gone && <ChatBox room={room} />}
      <div class="modal-actions">
        <button class="btn" onClick={onLeave}>
          Leave room
        </button>
        {room.phase !== 'closed' && (
          <button class="btn primary" onClick={() => room.dismissResult()}>
            {gone ? 'Back to room' : 'Play again'}
          </button>
        )}
      </div>
    </Modal>
  );
}
