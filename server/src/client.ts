import { randomBytes } from 'node:crypto';
import WebSocket from 'ws';
import type { ClientMsg, GameEvent, RoomView, ServerMsg } from '../../shared/protocol';

/** Client WebSocket minimal pour les tests et les joueurs simulés. */
export class TestClient {
  ws!: WebSocket;
  view: RoomView | null = null;
  events: GameEvent[] = [];
  inbox: ServerMsg[] = [];
  raw: string[] = [];
  voice: Buffer[] = [];
  bytes = 0;
  keepRaw = false;
  token = randomBytes(24).toString('hex');
  onState?: (v: RoomView) => void;
  onMsg?: (m: ServerMsg) => void;
  private waiters: { pred: (m: ServerMsg) => boolean; res: (m: ServerMsg) => void }[] = [];

  constructor(public url: string, public name: string) {}

  async connect() {
    this.ws = new WebSocket(this.url);
    this.ws.on('message', (d, bin) => {
      const b = d as Buffer;
      this.bytes += b.length;
      if (bin) { this.voice.push(b); return; }
      const txt = b.toString();
      if (this.keepRaw) this.raw.push(txt);
      const m = JSON.parse(txt) as ServerMsg;
      if (m.t === 'state') { this.view = m.view; this.onState?.(m.view); }
      else {
        if (m.t === 'event') this.events.push(m.event);
        if (m.t === 'left') this.view = null;
        this.inbox.push(m);
        if (this.inbox.length > 500) this.inbox.shift();
      }
      this.onMsg?.(m);
      this.waiters = this.waiters.filter((w) => { if (w.pred(m)) { w.res(m); return false; } return true; });
    });
    await new Promise((res, rej) => { this.ws.once('open', res); this.ws.once('error', rej); });
    const w = this.next('welcome');
    this.send({ t: 'hello', token: this.token, name: this.name });
    await w;
    return this;
  }

  send(m: ClientMsg) { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }

  wait(pred: (m: ServerMsg) => boolean, ms = 8000, label = 'message'): Promise<ServerMsg> {
    return new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error(`${this.name}: délai dépassé (${label}). Derniers messages: ${JSON.stringify(this.inbox.slice(-3))}`)), ms);
      this.waiters.push({ pred, res: (m) => { clearTimeout(t); res(m); } });
    });
  }
  next<T extends ServerMsg['t']>(t: T, ms = 8000): Promise<Extract<ServerMsg, { t: T }>> {
    return this.wait((m) => m.t === t, ms, t) as Promise<Extract<ServerMsg, { t: T }>>;
  }
  async until(pred: (v: RoomView) => boolean, label = 'état', ms = 8000): Promise<RoomView> {
    if (this.view && pred(this.view)) return this.view;
    const m = await this.wait((x) => x.t === 'state' && pred(x.view), ms, label);
    return (m as Extract<ServerMsg, { t: 'state' }>).view;
  }
  async error(m: ClientMsg) {
    const e = this.next('error');
    this.send(m);
    return (await e).message;
  }
  get me() { return this.view!.players.find((p) => p.id === this.view!.you)!; }
  close() { this.ws.terminate(); }
}
