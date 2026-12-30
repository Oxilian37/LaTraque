import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomInt } from 'node:crypto';
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import { defaultConfig, type GameConfig } from '../../shared/config';
import { VOICE_FRAME, type ClientMsg, type ServerMsg } from '../../shared/protocol';
import type { LatLng } from '../../shared/geo';
import { GameError, Room, type Place, type RoomHooks, type RoomState } from './game';
import { Store } from './store';
import { fetchPlaces } from './places';

export interface ServerOptions {
  port?: number;
  host?: string;
  config?: GameConfig;
  dataDir?: string | null;
  dev?: boolean;
  devSpeed?: number;
  webDir?: string;
  places?: (c: LatLng, r: number) => Promise<Place[]>;
  overpass?: string[];
  nominatim?: string;
  /** Lance des joueurs simulés (mode développement uniquement). */
  spawnBot?: (url: string, code: string) => void;
}

interface Conn { ws: WebSocket; key: string; name: string; alive: boolean; budget: number; voiceBudget: number; ip: string }
interface Speaker { key: string; since: number; last: number }

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' };

export async function startServer(opts: ServerOptions = {}) {
  const cfg = opts.config ?? defaultConfig;
  const store = new Store(opts.dataDir ?? null, cfg);
  const rooms = new Map<string, Room>();
  const conns = new Map<string, Conn>();
  const where = new Map<string, Room>();
  const speakers = new Map<Room, Map<string, Speaker>>();
  const joinFails = new Map<string, { n: number; at: number }>();
  const overpass = opts.overpass ?? ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
  const getPlaces: (c: LatLng, r: number, partial: (p: Place[]) => void) => Promise<Place[]> = opts.places ?? ((c, r, partial) => fetchPlaces(c, r, overpass, cfg.missions.overpassTimeoutMs, opts.nominatim ?? 'https://nominatim.openstreetmap.org/search', partial));

  const send = (key: string, msg: ServerMsg) => {
    const c = conns.get(key);
    if (c && c.ws.readyState === WebSocket.OPEN) c.ws.send(JSON.stringify(msg));
  };

  const makeRoom = (init: RoomState | { code: string; now: number }) => {
    let room: Room;
    const hooks: RoomHooks = {
      send: (key, msg) => {
        if (msg.t === 'left') where.delete(key);
        send(key, msg);
      },
      finished: (r, keys) => { releaseAll(room); store.save(r, keys); },
      reportPlace: (k) => store.ban(k),
      isBanned: (k) => store.isBanned(k),
      wantPlaces: (c, r) => {
        const tag = `${c.lat},${c.lng},${r}`;
        if (room.placesTag === tag) return;
        room.placesTag = tag;
        room.pendingPlaces = [];
        const give = (pl: Place[]) => { if (pl.length && room.placesTag === tag) room.setPlaces(pl); };
        getPlaces(c, r, give).then((pl) => { give(pl); if (!pl.length && room.placesTag === tag) room.placesTag = ''; }).catch(() => {});
      },
    };
    room = new Room(cfg, hooks, init);
    rooms.set(room.s.code, room);
    return room;
  };

  for (const st of store.loadRooms()) {
    const room = makeRoom(st);
    for (const k of room.keys()) { where.set(k, room); room.setConnected(k, false); }
  }

  // ----- Vocal : relais en direct, rien n'est conservé -----
  const release = (room: Room, channel: string) => {
    const sp = speakers.get(room);
    if (!sp?.delete(channel)) return;
    for (const k of room.listeners(channel)) send(k, { t: 'speaker', slot: null, id: null, name: null });
  };
  const releaseAll = (room: Room) => {
    const sp = speakers.get(room);
    if (!sp?.size) return;
    sp.clear();
    for (const k of room.keys()) send(k, { t: 'speaker', slot: null, id: null, name: null });
  };
  const releaseKey = (room: Room, key: string) => {
    for (const [ch, sp] of speakers.get(room) ?? []) if (sp.key === key) release(room, ch);
  };
  const talk = (room: Room, key: string, on: boolean) => {
    if (!on) return releaseKey(room, key);
    const v = room.voiceChannel(key);
    if (!v) return;
    let sp = speakers.get(room);
    if (!sp) speakers.set(room, (sp = new Map()));
    const cur = sp.get(v.channel);
    if (cur && cur.key !== key) {
      const o = room.voiceChannel(cur.key);
      send(key, { t: 'speaker', slot: o?.slot ?? null, id: o?.id ?? null, name: o?.name ?? null });
      return;
    }
    sp.set(v.channel, { key, since: Date.now(), last: Date.now() });
    for (const k of room.listeners(v.channel)) send(k, { t: 'speaker', slot: v.slot, id: v.id, name: v.name });
  };
  const relay = (c: Conn, data: Buffer) => {
    const room = where.get(c.key);
    if (!room || data.length < 2 || data.length > cfg.voice.maxFrameBytes || data[0] !== VOICE_FRAME) return;
    if (--c.voiceBudget < 0) return;
    const v = room.voiceChannel(c.key);
    if (!v) return;
    const sp = speakers.get(room)?.get(v.channel);
    if (!sp || sp.key !== c.key) return;
    sp.last = Date.now();
    const out = Buffer.allocUnsafe(data.length + 2);
    out[0] = VOICE_FRAME;
    out.writeUInt16BE(v.slot, 1);
    data.copy(out, 3, 1);
    for (const k of room.listeners(v.channel)) {
      if (k === c.key) continue;
      const o = conns.get(k);
      if (o && o.ws.readyState === WebSocket.OPEN && o.ws.bufferedAmount < 256000) o.ws.send(out);
    }
  };

  const pushState = (room: Room) => {
    room.dirty = false;
    for (const k of room.keys()) {
      if (!conns.has(k)) continue;
      const view = room.view(k);
      if (view) send(k, { t: 'state', view });
    }
  };

  const cleanName = (n: unknown) => {
    const name = typeof n === 'string' ? n.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().replace(/\s+/g, ' ') : '';
    if (name.length < cfg.lobby.nameMin || name.length > cfg.lobby.nameMax) throw new GameError(`Le pseudo doit faire entre ${cfg.lobby.nameMin} et ${cfg.lobby.nameMax} caractères.`);
    return name;
  };

  const leaveRoom = (key: string) => {
    const room = where.get(key);
    if (!room) return;
    releaseKey(room, key);
    where.delete(key);
    room.leave(key);
    pushState(room);
  };

  let url = '';
  const onMessage = (c: Conn, msg: ClientMsg) => {
    if (msg.t === 'ping') { c.ws.send('{"t":"pong"}'); return; }
    if (msg.t === 'hello') {
      if (c.key) return;
      if (typeof msg.token !== 'string' || msg.token.length < 32 || msg.token.length > 128) throw new GameError('Identifiant invalide.');
      const name = cleanName(msg.name);
      c.key = createHash('sha256').update(msg.token).digest('hex');
      c.name = name;
      const old = conns.get(c.key);
      if (old) { old.key = ''; old.ws.close(4000, 'replaced'); }
      conns.set(c.key, c);
      send(c.key, { t: 'welcome', config: cfg, dev: !!opts.dev });
      const room = where.get(c.key);
      if (room && room.member(c.key)) { room.setConnected(c.key, true); room.rename(c.key, name); pushState(room); }
      else { where.delete(c.key); send(c.key, { t: 'left' }); }
      return;
    }
    if (!c.key) throw new GameError('Connexion non initialisée.');
    const room = where.get(c.key);
    switch (msg.t) {
      case 'rename':
        c.name = cleanName(msg.name);
        if (room) { room.rename(c.key, c.name); pushState(room); }
        return;
      case 'create': {
        leaveRoom(c.key);
        let code: string;
        do code = Array.from({ length: cfg.lobby.codeLength }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
        while (rooms.has(code));
        const r = makeRoom({ code, now: Date.now() });
        if (opts.dev && opts.devSpeed) r.s.speed = opts.devSpeed;
        r.join(c.key, c.name);
        where.set(c.key, r);
        pushState(r);
        return;
      }
      case 'join': {
        const f = joinFails.get(c.ip);
        if (f && Date.now() - f.at > 60000) joinFails.delete(c.ip);
        else if (f && f.n >= 15) throw new GameError('Trop d’essais. Réessaie dans une minute.');
        const r = rooms.get(String(msg.code ?? '').toUpperCase().trim());
        if (!r) {
          const cur = joinFails.get(c.ip) ?? { n: 0, at: Date.now() };
          cur.n++;
          joinFails.set(c.ip, cur);
          throw new GameError('Aucune partie avec ce code.');
        }
        if (room === r) { pushState(r); return; }
        r.join(c.key, c.name);
        leaveRoom(c.key);
        where.set(c.key, r);
        pushState(r);
        return;
      }
      case 'leave': leaveRoom(c.key); send(c.key, { t: 'left' }); return;
      case 'history': send(c.key, { t: 'history', entries: store.history(c.key) }); return;
      case 'replay': {
        const replay = store.replay(String(msg.id), c.key);
        if (!replay) throw new GameError('Cette partie n’est plus disponible.');
        send(c.key, { t: 'replay', replay });
        return;
      }
      case 'erase':
        leaveRoom(c.key);
        for (const r of rooms.values()) { r.forget(c.key); pushState(r); }
        store.erase(c.key);
        store.saveRooms([...rooms.values()].map((r) => r.s));
        send(c.key, { t: 'erased' });
        conns.delete(c.key);
        c.key = '';
        c.ws.close(1000);
        return;
    }
    if (!room) throw new GameError('Tu n’es dans aucune partie.');
    if (msg.t === 'talk') { talk(room, c.key, !!msg.on); return; }
    if (msg.t === 'dev') {
      if (!opts.dev) throw new GameError('Commande inconnue.');
      if (msg.action === 'speed') { room.s.speed = Math.max(1, Math.min(120, Number(msg.value) || 1)); pushState(room); }
      if (msg.action === 'bot' && room.s.phase === 'lobby') for (let i = 0; i < Math.min(25, Number(msg.value) || 1); i++) opts.spawnBot?.(url, room.s.code);
      return;
    }
    const before = room.s.phase;
    const channel = room.voiceChannel(c.key)?.channel;
    if (msg.t === 'kick') {
      const target = room.s.players.find((p) => p.id === msg.id);
      if (target && room.view(c.key)?.isHost) releaseKey(room, target.key);
    }
    room.handle(c.key, msg);
    if (before !== room.s.phase && (before === 'selection' || before === 'ended')) releaseAll(room);
    if (channel !== room.voiceChannel(c.key)?.channel) releaseKey(room, c.key);
    // Les positions sont diffusées au rythme du tick ; les autres actions tout de suite.
    if (msg.t !== 'pos') pushState(room);
  };

  const server = http.createServer((req, res) => {
    let u: URL;
    let pathname: string;
    try { u = new URL(req.url ?? '/', 'http://x'); pathname = decodeURIComponent(u.pathname); } catch { res.writeHead(400).end(); return; }
    if (u.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
      res.end(JSON.stringify({ ok: true, rooms: rooms.size, clients: conns.size }));
      return;
    }
    if (opts.webDir) {
      const root = path.resolve(opts.webDir);
      let file = path.join(root, path.normalize(pathname));
      if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html');
      if (fs.existsSync(file)) {
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
        fs.createReadStream(file).pipe(res);
        return;
      }
    }
    res.writeHead(u.pathname === '/' ? 200 : 404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Serveur La Traque');
  });

  const trustProxy = !['', '0', 'false', 'off', 'no'].includes((process.env.TRUST_PROXY ?? '').trim().toLowerCase());
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16384, perMessageDeflate: false });
  wss.on('connection', (ws, req) => {
    const fwd = trustProxy ? String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() : '';
    const c: Conn = { ws, key: '', name: '', alive: true, budget: 60, voiceBudget: 60, ip: fwd || req.socket.remoteAddress || '' };
    const helloTimer = setTimeout(() => { if (!c.key) ws.close(4001); }, 10000);
    ws.on('pong', () => { c.alive = true; });
    ws.on('error', () => ws.terminate());
    ws.on('message', (raw: RawData, isBinary) => {
      c.alive = true;
      const buf = raw as Buffer;
      if (isBinary) { if (c.key) relay(c, buf); return; }
      if (--c.budget < 0) return;
      try {
        const msg = JSON.parse(buf.toString());
        if (!msg || typeof msg.t !== 'string') return;
        onMessage(c, msg);
      } catch (e) {
        if (!(e instanceof GameError)) console.error(e);
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: 'error', message: e instanceof GameError ? e.message : 'Requête invalide.' }));
      }
    });
    ws.on('close', () => {
      clearTimeout(helloTimer);
      if (!c.key || conns.get(c.key) !== c) return;
      conns.delete(c.key);
      const room = where.get(c.key);
      if (room) { releaseKey(room, c.key); room.setConnected(c.key, false); pushState(room); }
    });
  });

  let last = Date.now();
  let lastSave = Date.now();
  let lastPurge = Date.now();
  const loop = setInterval(() => {
    const now = Date.now();
    const dt = now - last;
    last = now;
    for (const c of conns.values()) { c.budget = 60; c.voiceBudget = 60; }
    for (const [code, room] of rooms) {
      try {
        room.tick(dt);
        for (const [ch, sp] of speakers.get(room) ?? []) {
          if (now - sp.since > cfg.voice.maxTalkSec * 1000 || now - sp.last > cfg.voice.idleReleaseMs + 1500 || room.voiceChannel(sp.key)?.channel !== ch) release(room, ch);
        }
        if (room.disposable) {
          for (const k of room.keys()) where.delete(k);
          rooms.delete(code);
          speakers.delete(room);
          continue;
        }
        if (room.dirty) pushState(room);
      } catch (e) { console.error(e); }
    }
    if (now - lastSave > 10000) { lastSave = now; store.saveRooms([...rooms.values()].map((r) => r.s)); }
    if (now - lastPurge > 3600000) { lastPurge = now; store.purge(); joinFails.clear(); }
  }, cfg.game.tickMs);

  const beat = setInterval(() => {
    for (const c of conns.values()) {
      if (!c.alive) { c.ws.terminate(); continue; }
      c.alive = false;
      c.ws.ping();
    }
  }, 15000);

  await new Promise<void>((r) => server.listen(opts.port ?? 8787, opts.host ?? '0.0.0.0', r));
  const port = (server.address() as { port: number }).port;
  url = `ws://127.0.0.1:${port}/ws`;

  return {
    port, url, rooms, store,
    close: () => new Promise<void>((r) => {
      clearInterval(loop);
      clearInterval(beat);
      store.saveRooms([...rooms.values()].map((x) => x.s));
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      server.close(() => r());
      server.closeAllConnections();
    }),
  };
}
