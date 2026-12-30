import { randomBytes } from 'node:crypto';
import { hunterCount, type GameConfig } from '../../shared/config';
import { AGENT_IDS, NAMES, getAgents, teamName, type AgentId, type Team } from '../../shared/content';
import { bearing, compass8, distance, isLatLng, offset, type Circle, type LatLng } from '../../shared/geo';
import type {
  AlertKind, ClientMsg, ContactView, EffectView, EndReason, GameEvent, GameView, Heat, MarkerView,
  MissionView, Replay, RoomView, SectorView, ServerMsg, Settings, Phase,
} from '../../shared/protocol';
import { makeRiddle, shuffle, type Riddle, type Rng } from './riddles';

export interface Place extends LatLng {
  key: string;
  name: string;
}

export class GameError extends Error {}
const fail = (m: string): never => {
  throw new GameError(m);
};

const uid = () => randomBytes(6).toString('hex');
const sec = (s: number) => s * 1000;

interface Player {
  id: string;
  key: string;
  name: string;
  slot: number;
  connected: boolean;
  goneAt: number | null;
  ready: boolean;
  volunteer: boolean;
  team: Team | null;
  initialTeam: Team | null;
  agent: AgentId | null;
  safetyAt: number | null;
  left: boolean;
  leftAt: number | null;
  pos: LatLng | null;
  convertAt: number | null;
  capturedAt: number | null;
  captures: number;
  solved: number;
  reports: number;
  shieldUntil: number;
  smallReadyAt: number;
  reserve: number;
  ultimateUsed: boolean;
  out: boolean;
  fx: Partial<Record<Fx, number>>;
  lureDir: number;
  heat: Heat;
  alerted: boolean;
  lastAlertAt: number;
  track: [number, number, number][];
  lastTrackAt: number;
}
type Fx = 'veil' | 'stealth' | 'listen' | 'lure' | 'blaze' | 'revealed';
type TeamFx = 'fog' | 'revealHunters' | 'revealRunners' | 'invert';

interface Contact { runner: string; hunters: string[]; startedAt: number }
interface Mission extends LatLng {
  id: string;
  key: string;
  place: string;
  riddle: Riddle;
  solvedBy: string[];
  retry: Record<string, number>;
}
interface Trap extends LatLng { id: string; kind: 'trap' | 'decoy'; team: Team; owner: string; until: number }

interface Match {
  id: string;
  startedAt: number;
  huntAt: number;
  endsAt: number;
  hunting: boolean;
  initialRadius: number;
  scale: number;
  zone: Circle;
  plan: (Circle & { at: number })[];
  zones: (Circle & { at: number })[];
  stage: number;
  announced: boolean;
  nextScanAt: number;
  sectors: SectorView[];
  contacts: Contact[];
  missions: Mission[];
  places: Place[];
  traps: Trap[];
  fx: Partial<Record<TeamFx, number>>;
  nappe: boolean;
  illusion: boolean;
  log: { at: number; text: string }[];
}

export interface RoomState {
  code: string;
  phase: Phase;
  hostId: string;
  now: number;
  speed: number;
  nextSlot: number;
  settings: Settings;
  center: LatLng | null;
  players: Player[];
  kicked: string[];
  match: Match | null;
  result: RoomView['result'];
  emptySince: number | null;
}

export interface RoomHooks {
  send(key: string, msg: ServerMsg): void;
  finished(replay: Replay, keys: Record<string, string>): void;
  reportPlace(key: string): void;
  isBanned(key: string): boolean;
  wantPlaces?(center: LatLng, radius: number): void;
}

export function assignTeams<T extends { volunteer: boolean }>(players: T[], cfg: GameConfig, rng: Rng): Set<T> {
  const n = hunterCount(players.length, cfg);
  const vol = shuffle(players.filter((p) => p.volunteer), rng);
  const rest = shuffle(players.filter((p) => !p.volunteer), rng);
  return new Set([...vol, ...rest].slice(0, n));
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const other = (t: Team): Team => (t === 'hunter' ? 'runner' : 'hunter');

export class Room {
  s: RoomState;
  dirty = true;

  constructor(public cfg: GameConfig, private hooks: RoomHooks, init: RoomState | { code: string; now: number }, private rng: Rng = Math.random) {
    if ('players' in init) {
      this.s = init;
      return;
    }
    const h = cfg.host;
    this.s = {
      code: init.code, phase: 'lobby', hostId: '', now: init.now, speed: 1, nextSlot: 1,
      settings: { durationMin: h.durationMin.default, scanEveryMin: h.scanEveryMin.default, zoneDiameter: h.zoneDiameter.default },
      center: null, players: [], kicked: [], match: null, result: null, emptySince: null,
    };
  }

  // ---------- Membres ----------
  private get active() { return this.s.players.filter((p) => !p.left); }
  private byId(id: string) { return this.s.players.find((p) => p.id === id); }
  member(key: string) { return this.s.players.find((p) => p.key === key && !p.left); }

  join(key: string, name: string): string {
    const existing = this.member(key);
    if (existing) { this.setConnected(key, true); return existing.id; }
    if (this.s.phase !== 'lobby') fail('Cette partie a déjà commencé.');
    if (this.s.kicked.includes(key)) fail('L’hôte t’a exclu de cette partie.');
    let unique = name;
    for (let i = 2; this.s.players.some((p) => p.name.toLowerCase() === unique.toLowerCase()); i++) unique = `${name} ${i}`;
    const p: Player = {
      id: uid(), key, name: unique, slot: this.s.nextSlot++ & 0xffff, connected: true, goneAt: null,
      ready: false, volunteer: false, team: null, initialTeam: null, agent: null, safetyAt: null, left: false, leftAt: null,
      pos: null, convertAt: null, capturedAt: null, captures: 0, solved: 0, reports: 0, shieldUntil: 0, smallReadyAt: 0, reserve: 0,
      ultimateUsed: false, out: false, fx: {}, lureDir: 0, heat: 'none', alerted: false, lastAlertAt: 0, track: [], lastTrackAt: 0,
    };
    this.s.players.push(p);
    if (!this.s.hostId) this.s.hostId = p.id;
    this.s.emptySince = null;
    this.dirty = true;
    return p.id;
  }

  setConnected(key: string, on: boolean) {
    const p = this.member(key);
    if (!p) return;
    p.connected = on;
    p.goneAt = on ? null : this.s.now;
    this.s.emptySince = this.active.some((q) => q.connected) ? null : this.s.now;
    this.dirty = true;
  }

  rename(key: string, name: string) {
    const p = this.member(key);
    if (p && this.s.phase === 'lobby') { p.name = name; this.dirty = true; }
  }

  get disposable() {
    if (this.active.length === 0) return true;
    return this.s.emptySince !== null && this.s.now - this.s.emptySince > sec(this.cfg.lobby.idleRoomSec);
  }

  leave(key: string) {
    const p = this.member(key);
    if (!p) return;
    this.remove(p);
  }

  private remove(p: Player) {
    const s = this.s;
    if (s.phase === 'lobby' || s.phase === 'selection') s.players = s.players.filter((q) => q !== p);
    else { p.left = true; p.leftAt = s.now; p.connected = false; }
    if (s.hostId === p.id) this.transferHost();
    if (s.phase === 'selection' && !this.balanced()) {
      this.toLobby();
      this.broadcast('info', `${p.name} est parti. Les camps sont à reformer.`);
    }
    if (s.phase === 'playing') {
      const m = s.match!;
      this.log(`${p.name} a quitté la partie`);
      this.broadcast('info', `${p.name} a quitté la partie.`);
      for (const c of [...m.contacts]) {
        if (c.runner === p.id) m.contacts = m.contacts.filter((x) => x !== c);
        else if (c.hunters.includes(p.id)) {
          c.hunters = c.hunters.filter((h) => h !== p.id);
          if (!c.hunters.length) this.endContact(c, 'escape');
        }
      }
      m.traps = m.traps.filter((t) => t.owner !== p.id);
      this.checkEnd();
    }
    if (!this.active.some((q) => q.connected)) s.emptySince = s.now;
    this.dirty = true;
  }

  private transferHost() {
    const next = this.active.find((p) => p.connected) ?? this.active[0];
    this.s.hostId = next?.id ?? '';
    if (next) this.broadcast('info', `${next.name} est maintenant l’hôte.`);
  }

  /** Efface toute trace d'un joueur dans une partie en mémoire. */
  forget(key: string) {
    this.leave(key);
    for (const p of this.s.players) {
      if (p.key !== key) continue;
      p.track = [];
      if (this.s.match) this.s.match.log = this.s.match.log.filter((e) => !e.text.includes(p.name));
      p.name = 'Joueur effacé';
      p.key = '';
      p.pos = null;
    }
  }

  // ---------- Commandes ----------
  handle(key: string, msg: ClientMsg) {
    const p = this.member(key) ?? fail('Tu n’es dans aucune partie.');
    const s = this.s;
    const host = () => { if (p.id !== s.hostId) fail('Seul l’hôte peut faire ça.'); };
    const phase = (...ph: Phase[]) => { if (!ph.includes(s.phase)) fail('Action impossible à ce moment de la partie.'); };
    switch (msg.t) {
      case 'leave': this.remove(p); break;
      case 'kick': {
        host(); phase('lobby', 'selection');
        const q = this.active.find((x) => x.id === msg.id) ?? fail('Joueur introuvable.');
        if (q === p) fail('Tu ne peux pas t’exclure toi-même.');
        s.kicked.push(q.key);
        this.remove(q);
        this.hooks.send(q.key, { t: 'left', reason: 'L’hôte t’a exclu de la partie.' });
        break;
      }
      case 'volunteer': phase('lobby'); p.volunteer = !!msg.on; break;
      case 'ready': phase('lobby'); p.ready = !!msg.on; break;
      case 'settings': {
        host(); phase('lobby');
        const next = { ...s.settings };
        for (const k of ['durationMin', 'scanEveryMin', 'zoneDiameter'] as const) {
          const v = msg.settings?.[k];
          if (v === undefined) continue;
          const r = this.cfg.host[k];
          if (typeof v !== 'number' || !Number.isFinite(v) || v < r.min || v > r.max) fail(`Réglage hors limites (${r.min} à ${r.max}).`);
          next[k] = v;
        }
        const resized = next.zoneDiameter !== s.settings.zoneDiameter;
        s.settings = next;
        if (resized && s.center) this.hooks.wantPlaces?.(s.center, next.zoneDiameter / 2);
        break;
      }
      case 'zone':
        host(); phase('lobby');
        if (!isLatLng(msg.center)) fail('Position invalide.');
        s.center = { lat: msg.center.lat, lng: msg.center.lng };
        this.hooks.wantPlaces?.(s.center, s.settings.zoneDiameter / 2);
        break;
      case 'formTeams': {
        host(); phase('lobby');
        const b = this.blockers();
        if (b.length) fail(b[0]);
        const hunters = assignTeams(s.players, this.cfg, this.rng);
        for (const q of s.players) {
          q.team = q.initialTeam = hunters.has(q) ? 'hunter' : 'runner';
          q.agent = null; q.safetyAt = null;
        }
        s.phase = 'selection';
        this.hooks.wantPlaces?.(s.center!, s.settings.zoneDiameter / 2);
        break;
      }
      case 'backToLobby': host(); phase('selection'); this.toLobby(); break;
      case 'agent':
        phase('selection');
        if (!AGENT_IDS.includes(msg.agent)) fail('Agent inconnu.');
        p.agent = msg.agent;
        break;
      case 'safety': phase('selection'); p.safetyAt = msg.on ? s.now : null; break;
      case 'start': {
        host(); phase('selection');
        const b = this.blockers();
        if (b.length) fail(b[0]);
        this.start();
        break;
      }
      case 'pos':
        if (s.phase !== 'playing') return;
        if (!isLatLng(msg)) fail('Position invalide.');
        p.pos = { lat: msg.lat, lng: msg.lng };
        this.record(p);
        this.evaluate();
        break;
      case 'capture': phase('playing'); this.capture(p); break;
      case 'power': phase('playing'); this.power(p, msg.slot); break;
      case 'answer': phase('playing'); this.answer(p, msg.mission, msg.choice); break;
      case 'report': phase('playing'); this.report(p, msg.mission); break;
      case 'stop': host(); phase('playing'); this.finish(null, 'stopped'); break;
      case 'rematch': phase('ended'); this.rematch(p); break;
      default: fail('Commande inconnue.');
    }
    this.dirty = true;
  }

  private balanced() {
    const a = this.active;
    if (a.length < this.cfg.lobby.minPlayers) return false;
    const h = a.filter((p) => p.team === 'hunter').length;
    return h === hunterCount(a.length, this.cfg) && a.every((p) => p.team) && h < a.length;
  }

  blockers(): string[] {
    const s = this.s;
    const b: string[] = [];
    const a = this.active;
    const count = (n: number, one: string, many: string) => { if (n) b.push(n === 1 ? `1 joueur ${one}` : `${n} joueurs ${many}`); };
    if (s.phase === 'lobby') {
      if (a.length < this.cfg.lobby.minPlayers) b.push(`Il faut au moins ${this.cfg.lobby.minPlayers} joueurs.`);
      if (!s.center) b.push('L’hôte doit placer la zone.');
      count(a.filter((p) => !p.ready).length, 'n’est pas prêt.', 'ne sont pas prêts.');
    } else if (s.phase === 'selection') {
      if (!this.balanced()) b.push('Les camps ne sont pas équilibrés.');
      count(a.filter((p) => !p.agent).length, 'choisit encore son agent.', 'choisissent encore leur agent.');
      count(a.filter((p) => !p.safetyAt).length, 'doit valider les consignes.', 'doivent valider les consignes.');
    }
    return b;
  }

  private toLobby() {
    this.s.phase = 'lobby';
    for (const p of this.s.players) { p.team = p.initialTeam = null; p.agent = null; p.safetyAt = null; }
  }

  private rematch(p: Player) {
    const s = this.s;
    s.players = this.active;
    for (const q of s.players) {
      Object.assign(q, {
        ready: false, pos: null, convertAt: null, capturedAt: null, captures: 0, solved: 0, reports: 0, shieldUntil: 0, smallReadyAt: 0,
        reserve: 0, ultimateUsed: false, out: false, fx: {}, heat: 'none', alerted: false, lastAlertAt: 0, track: [], lastTrackAt: 0,
      });
    }
    s.match = null;
    s.result = null;
    this.toLobby();
    this.broadcast('info', `${p.name} lance une revanche !`);
  }

  // ---------- Déroulement ----------
  pendingPlaces: Place[] = [];
  placesTag = '';
  setPlaces(places: Place[]) {
    this.pendingPlaces = places;
    const m = this.s.match;
    if (m && this.s.phase === 'playing') {
      m.places = places;
      // Les lieux arrivent après le départ : on remplace les balises de secours intactes.
      for (const mi of m.missions) {
        if (!mi.key.startsWith('gen:') || mi.solvedBy.length) continue;
        const pl = this.pickPlace(m.missions.filter((x) => x !== mi), false);
        if (pl) Object.assign(mi, { lat: pl.lat, lng: pl.lng, key: pl.key, place: pl.name });
      }
      this.dirty = true;
    }
  }

  private start() {
    const s = this.s;
    const c = this.cfg;
    const now = s.now;
    const head = sec(c.game.headStartSec);
    const dur = sec(s.settings.durationMin * 60);
    const huntAt = now + head;
    const endsAt = c.game.headStartIncluded ? now + Math.max(dur, head + 60000) : huntAt + dur;
    const radius = s.settings.zoneDiameter / 2;
    const zone: Circle = { ...s.center!, radius };
    const plan: (Circle & { at: number })[] = [];
    let prev = zone;
    c.zone.shrinkAt.forEach((f, i) => {
      const r = Math.min(prev.radius, Math.max(c.zone.minRadius, radius * c.zone.shrinkTo[i]));
      const drift = (prev.radius - r) * c.zone.driftRatio * this.rng();
      const next = { ...offset(prev, drift, this.rng() * 360), radius: r };
      plan.push({ ...next, at: huntAt + (endsAt - huntAt) * f });
      prev = next;
    });
    s.match = {
      id: uid() + uid(), startedAt: now, huntAt, endsAt, hunting: false, initialRadius: radius,
      scale: clamp(radius / c.proximity.referenceRadius, c.proximity.scaleMin, c.proximity.scaleMax),
      zone, plan, zones: [{ ...zone, at: 0 }], stage: 0, announced: false,
      nextScanAt: c.scan.firstScanAtHuntStart ? huntAt : huntAt + sec(s.settings.scanEveryMin * 60),
      sectors: [], contacts: [], missions: [], places: this.pendingPlaces, traps: [], fx: {}, nappe: false, illusion: false, log: [],
    };
    s.phase = 'playing';
    for (let i = 0; i < c.missions.count; i++) this.addMission();
    this.log('Départ de la partie');
  }

  tick(dtMs: number) {
    const s = this.s;
    s.now += dtMs * s.speed;
    const now = s.now;
    const host = this.byId(s.hostId);
    if (host && host.goneAt !== null && now - host.goneAt > sec(this.cfg.lobby.hostGraceSec) && this.active.some((p) => p.connected)) {
      this.transferHost();
      this.dirty = true;
    }
    if (s.phase === 'lobby' || s.phase === 'selection') {
      for (const p of [...s.players]) if (p.goneAt !== null && now - p.goneAt > sec(this.cfg.lobby.lobbyDropSec)) this.remove(p);
      return;
    }
    if (s.phase !== 'playing') return;
    const m = s.match!;
    this.dirty = true;
    if (now >= m.endsAt) { this.finish('runner', 'timeout'); return; }
    if (!m.hunting && now >= m.huntAt) {
      m.hunting = true;
      this.log('La traque commence');
      this.broadcast('huntStart', `La traque commence ! Les ${NAMES.hunters} sont lâchés.`);
    }
    for (const p of this.active) {
      if (p.convertAt !== null && now >= p.convertAt) {
        p.convertAt = null;
        p.smallReadyAt = 0;
        this.emit(p, 'converted', `Tu es maintenant ${NAMES.hunter}. À toi de traquer !`);
      }
      this.record(p);
    }
    const next = m.plan[m.stage];
    if (next) {
      if (now >= next.at) {
        m.zone = { lat: next.lat, lng: next.lng, radius: next.radius };
        m.zones.push({ ...m.zone, at: (now - m.startedAt) / 1000 });
        m.stage++;
        m.announced = false;
        this.log(`La zone rétrécit (${m.stage}/${m.plan.length})`);
        this.broadcast('shrink', 'La zone a rétréci !');
        for (const mi of m.missions) {
          if (distance(mi, m.zone) > m.zone.radius - 5) {
            const pl = this.pickPlace(m.missions.filter((x) => x !== mi), true)!;
            Object.assign(mi, { lat: pl.lat, lng: pl.lng, key: pl.key, place: pl.name });
          }
        }
      } else if (!m.announced && now >= next.at - sec(this.cfg.zone.announceSec)) {
        m.announced = true;
        this.broadcast('shrinkSoon', `La zone rétrécit dans ${Math.round((next.at - now) / 1000)} s.`);
      }
    }
    if (m.hunting && now >= m.nextScanAt) {
      this.scan();
      m.nextScanAt += sec(s.settings.scanEveryMin * 60);
      if (m.nextScanAt <= now) m.nextScanAt = now + sec(s.settings.scanEveryMin * 60);
    }
    m.traps = m.traps.filter((t) => t.until > now);
    this.evaluate();
  }

  private record(p: Player) {
    const m = this.s.match!;
    if (!p.pos) return;
    if (p.track.length && this.s.now - p.lastTrackAt < sec(this.cfg.game.trackEverySec)) return;
    p.lastTrackAt = this.s.now;
    p.track.push([Math.round((this.s.now - m.startedAt) / 100) / 10, +p.pos.lat.toFixed(6), +p.pos.lng.toFixed(6)]);
  }

  private get runners() { return this.active.filter((p) => p.team === 'runner'); }
  private get hunters() { return this.active.filter((p) => p.team === 'hunter' && p.convertAt === null); }
  private on(p: Player, f: Fx) { return (p.fx[f] ?? 0) > this.s.now; }
  private teamOn(f: TeamFx) { return (this.s.match!.fx[f] ?? 0) > this.s.now; }
  private shielded(p: Player) { return p.shieldUntil > this.s.now; }
  private canAct(p: Player) { return this.s.match!.hunting && p.convertAt === null && !!p.pos; }
  private contactRadius(h: Player) {
    return this.cfg.contact.radius * (this.on(h, 'blaze') ? this.cfg.powers.silex.blazeFactor : 1);
  }

  private scanRadius() {
    const c = this.cfg.scan;
    return clamp(this.s.match!.zone.radius * c.radiusRatio, c.radiusMin, c.radiusMax);
  }

  private sector(at: LatLng, radius: number, kind: SectorView['kind']): SectorView {
    const c = offset(at, radius * this.cfg.scan.offsetRatio * Math.sqrt(this.rng()), this.rng() * 360);
    return { id: uid(), lat: c.lat, lng: c.lng, radius, at: this.s.now, kind };
  }

  private randomIn(z: Circle, ratio = 0.85): LatLng {
    return offset(z, z.radius * ratio * Math.sqrt(this.rng()), this.rng() * 360);
  }

  private scan() {
    const m = this.s.match!;
    const r = this.scanRadius();
    if (m.nappe) {
      m.nappe = false;
      m.sectors = [];
      this.broadcast('scan', `La Nappe de Brume a masqué le ${NAMES.scan.toLowerCase()}.`);
      this.log(`${NAMES.scan} masqué par la Nappe`);
      return;
    }
    const targets = this.runners.filter((p) => p.pos && !this.shielded(p));
    m.sectors = shuffle(targets, this.rng).map((p) => this.sector(m.illusion ? this.randomIn(m.zone) : p.pos!, r, 'scan'));
    this.log(m.illusion ? `${NAMES.scan} trompé par l’Illusion` : NAMES.scan);
    this.team('hunter', 'scan', `${NAMES.scan} : ${m.sectors.length} secteur${m.sectors.length > 1 ? 's' : ''} repéré${m.sectors.length > 1 ? 's' : ''}.`);
    this.team('runner', 'scan', m.illusion ? `L’Illusion a trompé le ${NAMES.scan.toLowerCase()}.` : `Les ${NAMES.hunters} viennent de faire un ${NAMES.scan.toLowerCase()}.`);
    m.illusion = false;
  }

  private evaluate() {
    const s = this.s;
    const m = s.match!;
    const c = this.cfg;
    for (const p of this.active) {
      if (!p.pos) continue;
      const out = distance(p.pos, m.zone) > m.zone.radius + c.zone.outTolerance;
      if (out && !p.out) this.emit(p, 'outOfZone', 'Hors zone ! Tout le monde te voit.');
      p.out = out;
    }
    if (!m.hunting) return;

    for (const t of [...m.traps]) {
      if (t.kind !== 'trap') continue;
      const foes = t.team === 'runner' ? this.hunters : this.runners;
      const v = foes.find((f) => f.pos && distance(f.pos, t) <= c.powers.silex.trapRadius);
      if (!v) continue;
      m.traps = m.traps.filter((x) => x !== t);
      const d = t.team === 'runner' ? c.powers.silex.wireRevealSec : c.powers.silex.emberRevealSec;
      v.fx.revealed = s.now + sec(d);
      this.team(t.team, 'trap', `Piège déclenché : ${v.name} est visible ${d} s.`);
      this.emit(v, 'trap', `Tu es tombé dans un piège ! Visible ${d} s.`);
    }

    // Contacts en cours
    for (const ct of [...m.contacts]) {
      const r = this.byId(ct.runner)!;
      if (s.now - ct.startedAt >= sec(c.contact.maxSec)) { this.endContact(ct, 'timeout'); continue; }
      const before = ct.hunters;
      ct.hunters = this.hunters
        .filter((h) => {
          if (!h.pos) return false;
          const d = distance(h.pos, r.pos!);
          const lim = this.contactRadius(h);
          return before.includes(h.id) ? d <= lim + (c.contact.exitRadius - c.contact.radius) : d <= lim;
        })
        .map((h) => h.id);
      for (const id of ct.hunters) if (!before.includes(id)) this.emit(this.byId(id)!, 'contact', `${NAMES.contact} avec ${r.name} !`);
      if (!ct.hunters.length) { ct.hunters = before; this.endContact(ct, 'escape'); }
    }
    // Nouveaux contacts
    for (const r of this.runners) {
      if (!r.pos || this.shielded(r) || m.contacts.some((x) => x.runner === r.id)) continue;
      const hs = this.hunters.filter((h) => h.pos && distance(h.pos, r.pos!) <= this.contactRadius(h));
      if (!hs.length) continue;
      m.contacts.push({ runner: r.id, hunters: hs.map((h) => h.id), startedAt: s.now });
      this.log(`${NAMES.contact} entre ${hs[0].name} et ${r.name}`);
      this.emit(r, 'contact', `${NAMES.contact} ! Ne cours plus.`);
      for (const h of hs) this.emit(h, 'contact', `${NAMES.contact} avec ${r.name} ! Trouve cette ${NAMES.runner}.`);
    }

    // Indices et alertes
    const rank: Record<Heat, number> = { none: 0, cold: 1, warm: 2, hot: 3 };
    for (const h of this.hunters) {
      const heat = this.heatFor(h);
      if (rank[heat] > rank[h.heat] && heat !== 'cold') this.emit(h, 'heat', heat === 'hot' ? `Chaud ! Une ${NAMES.runner} est tout près.` : 'Tiède… tu te rapproches.');
      h.heat = heat;
    }
    for (const r of this.runners) {
      const a = this.alertFor(r);
      if (a && !r.alerted && s.now - r.lastAlertAt >= sec(c.proximity.alertRepeatSec)) {
        r.lastAlertAt = s.now;
        this.emit(r, 'approach', `Un ${NAMES.hunter} approche !`);
      }
      r.alerted = !!a;
    }
  }

  private heatFor(h: Player): Heat {
    if (!h.pos) return 'none';
    const m = this.s.match!;
    const c = this.cfg.proximity;
    let best = Infinity;
    for (const r of this.runners) {
      if (!r.pos || this.shielded(r)) continue;
      const f = this.on(r, 'veil') ? this.cfg.powers.brume.veilFactor : 1;
      best = Math.min(best, distance(h.pos, r.pos) / (m.scale * f));
    }
    for (const t of m.traps) if (t.kind === 'decoy') best = Math.min(best, distance(h.pos, t) / m.scale);
    return best <= c.hot ? 'hot' : best <= c.warm ? 'warm' : best <= c.cold ? 'cold' : 'none';
  }

  private alertRadius(r: Player) {
    return this.cfg.proximity.alert * this.s.match!.scale * (this.on(r, 'listen') ? this.cfg.powers.echo.listenFactor : 1);
  }

  private nearest(from: LatLng, list: Player[]) {
    let best: Player | null = null;
    let d = Infinity;
    for (const p of list) {
      if (!p.pos) continue;
      const x = distance(from, p.pos);
      if (x < d) { d = x; best = p; }
    }
    return best ? { p: best, d } : null;
  }

  private alertFor(r: Player): { dir: number } | null {
    if (!r.pos || !this.s.match!.hunting || this.teamOn('fog')) return null;
    if (this.on(r, 'lure')) return { dir: r.lureDir };
    const n = this.nearest(r.pos, this.hunters.filter((h) => !this.on(h, 'stealth')));
    if (!n || n.d > this.alertRadius(r)) return null;
    return { dir: compass8(bearing(r.pos, n.p.pos!) + (this.teamOn('invert') ? 180 : 0)) };
  }

  private endContact(ct: Contact, why: 'escape' | 'timeout' | 'spark') {
    const m = this.s.match!;
    m.contacts = m.contacts.filter((x) => x !== ct);
    const r = this.byId(ct.runner)!;
    const c = this.cfg;
    const d = why === 'escape' ? c.contact.escapeShieldSec : why === 'timeout' ? c.contact.timeoutShieldSec : c.powers.silex.sparkShieldSec;
    r.shieldUntil = Math.max(r.shieldUntil, this.s.now + sec(d));
    this.log(`${r.name} échappe au ${NAMES.contact}`);
    this.emit(r, 'shield', `${why === 'escape' ? 'Tu t’en sors !' : 'Tu as tenu bon !'} À l’abri pendant ${d} s.`);
    for (const id of ct.hunters) {
      const h = this.byId(id);
      if (h && !h.left) this.emit(h, 'contactEnd', `${r.name} t’a échappé.`);
    }
  }

  private capture(r: Player) {
    const m = this.s.match!;
    if (r.team !== 'runner') fail(`Seule une ${NAMES.runner} peut confirmer sa capture.`);
    const ct = m.contacts.find((x) => x.runner === r.id) ?? fail(`La capture n’est possible que pendant un ${NAMES.contact}.`);
    const h = this.nearest(r.pos!, ct.hunters.map((id) => this.byId(id)!))?.p;
    if (h) h.captures++;
    m.contacts = m.contacts.filter((x) => x !== ct);
    m.traps = m.traps.filter((t) => t.owner !== r.id);
    r.lastTrackAt = 0;
    r.track.push([Math.round((this.s.now - m.startedAt) / 100) / 10, +r.pos!.lat.toFixed(6), +r.pos!.lng.toFixed(6)]);
    r.team = 'hunter';
    r.capturedAt = this.s.now;
    r.convertAt = this.s.now + sec(this.cfg.game.convertSec);
    r.fx = {};
    r.shieldUntil = 0;
    r.heat = 'none';
    if (!this.cfg.powers.keepUltimateUsed) r.ultimateUsed = false;
    this.log(`Capture de ${r.name}${h ? ` par ${h.name}` : ''}`);
    this.broadcast('captured', `${r.name} rejoint les ${NAMES.hunters} !`);
    this.checkEnd();
  }

  private checkEnd() {
    if (this.s.phase !== 'playing') return;
    if (!this.runners.length) {
      const anyCaptured = this.s.players.some((p) => p.capturedAt !== null);
      const lastLeft = this.s.players.some((p) => p.left && p.team === 'runner' && p.leftAt === this.s.now);
      this.finish('hunter', lastLeft || !anyCaptured ? 'runnersLeft' : 'allCaptured');
    } else if (!this.active.some((p) => p.team === 'hunter')) this.finish('runner', 'huntersLeft');
  }

  private finish(winner: Team | null, reason: EndReason) {
    const s = this.s;
    const m = s.match!;
    const rel = (t: number | null) => (t === null ? null : Math.round((t - m.startedAt) / 100) / 10);
    const durationSec = Math.round((Math.min(s.now, m.endsAt) - m.startedAt) / 1000);
    this.log(winner ? `Victoire des ${teamName(winner, true)}` : 'Partie arrêtée par l’hôte');
    s.phase = 'ended';
    s.result = { id: m.id, winner, reason, durationSec };
    m.contacts = [];
    const keys: Record<string, string> = {};
    for (const p of s.players) {
      if (p.key) keys[p.id] = p.key;
      p.convertAt = null;
      if (p.pos && !p.left) p.track.push([durationSec, +p.pos.lat.toFixed(6), +p.pos.lng.toFixed(6)]);
    }
    this.hooks.finished({
      id: m.id, endedAt: Date.now(), durationSec, winner, reason, you: null, zones: m.zones, events: m.log,
      players: s.players.map((p) => ({ id: p.id, name: p.name, agent: p.agent!, initialTeam: p.initialTeam!, capturedAt: rel(p.capturedAt), leftAt: rel(p.leftAt), captures: p.captures, track: p.track })),
    }, keys);
    this.broadcast('end', winner ? `Victoire des ${teamName(winner, true)} !` : 'L’hôte a arrêté la partie.');
    this.dirty = true;
  }

  // ---------- Pouvoirs ----------
  private power(p: Player, slot: 'small' | 'ultimate') {
    const m = this.s.match!;
    const now = this.s.now;
    const c = this.cfg.powers;
    if (slot !== 'small' && slot !== 'ultimate') fail('Pouvoir inconnu.');
    if (!m.hunting) fail('Les pouvoirs s’activent au début de la traque.');
    if (!this.canAct(p)) fail('Tu ne peux pas agir pour le moment.');
    if (slot === 'small' && p.smallReadyAt > now) fail(`Ton ${NAMES.small.toLowerCase()} se recharge encore.`);
    if (slot === 'ultimate' && p.ultimateUsed) fail(`Tu as déjà utilisé ton ${NAMES.ultimate.toLowerCase()}.`);
    const pos = p.pos!;
    const until = (d: number) => now + sec(d);
    const team = p.team!;
    const info = getAgents(this.cfg).find((a) => a.id === p.agent)!.powers[team][slot];
    const target = () => this.nearest(pos, this.runners.filter((r) => !this.shielded(r)))?.p ?? fail(`Aucune ${NAMES.runner} détectable.`);
    const drop = (kind: Trap['kind'], d: number) => {
      m.traps = m.traps.filter((t) => t.owner !== p.id);
      m.traps.push({ id: uid(), kind, team, owner: p.id, until: until(d), ...pos });
    };
    let announce = false;
    switch (`${p.agent}.${team}.${slot}`) {
      case 'brume.runner.small': p.fx.veil = until(c.brume.veilSec); break;
      case 'brume.runner.ultimate': if (m.nappe) fail('La Nappe couvre déjà le prochain balayage.'); m.nappe = true; break;
      case 'brume.hunter.small': p.fx.stealth = until(c.brume.stealthSec); break;
      case 'brume.hunter.ultimate': m.fx.fog = until(c.brume.fogSec); announce = true; break;
      case 'echo.runner.small': p.fx.listen = until(c.echo.listenSec); break;
      case 'echo.runner.ultimate': m.fx.revealHunters = until(c.echo.revealHuntersSec); announce = true; break;
      case 'echo.hunter.small':
        m.sectors.push(this.sector(target().pos!, this.scanRadius() * c.echo.sonarFactor, 'sonar'));
        break;
      case 'echo.hunter.ultimate': m.fx.revealRunners = until(c.echo.revealRunnersSec); announce = true; break;
      case 'mirage.runner.small': drop('decoy', c.mirage.decoySec); break;
      case 'mirage.runner.ultimate': if (m.illusion) fail('L’Illusion est déjà en place.'); m.illusion = true; break;
      case 'mirage.hunter.small': {
        const t = target();
        t.fx.lure = until(c.mirage.lureSec);
        t.lureDir = (compass8(bearing(t.pos!, pos)) + 3 + Math.floor(this.rng() * 3)) % 8;
        break;
      }
      case 'mirage.hunter.ultimate': m.fx.invert = until(c.mirage.invertSec); break;
      case 'silex.runner.small': case 'silex.hunter.small': drop('trap', c.silex.trapLifeSec); break;
      case 'silex.runner.ultimate': {
        const ct = m.contacts.find((x) => x.runner === p.id);
        if (ct) this.endContact(ct, 'spark');
        p.shieldUntil = Math.max(p.shieldUntil, until(c.silex.sparkShieldSec));
        break;
      }
      case 'silex.hunter.ultimate':
        for (const r of this.runners) { r.shieldUntil = 0; r.fx = {}; }
        m.traps = m.traps.filter((t) => t.team === 'hunter');
        m.nappe = m.illusion = false;
        p.fx.blaze = until(c.silex.blazeSec);
        announce = true;
        break;
    }
    if (slot === 'ultimate') p.ultimateUsed = true;
    else if (p.reserve > 0) p.reserve--;
    else p.smallReadyAt = until(c.smallCooldownSec);
    this.log(`${p.name} utilise ${info.name}`);
    this.team(team, 'power', `${p.name} utilise ${info.name}.`);
    if (announce) this.team(other(team), 'power', `Les ${teamName(team, true)} déclenchent ${info.name} !`);
    this.evaluate();
  }

  // ---------- Balises ----------
  private pickPlace(others: LatLng[], fallback: boolean): Place | null {
    const m = this.s.match!;
    const c = this.cfg.missions;
    const z = m.zone;
    const used = new Set(m.missions.map((x) => x.key));
    const cands = m.places.filter((pl) => !used.has(pl.key) && !this.hooks.isBanned(pl.key) && distance(pl, z) <= z.radius * c.edgeMarginRatio);
    const gap = (pl: LatLng) => (others.length ? Math.min(...others.map((o) => distance(o, pl))) : Infinity);
    const good = cands.filter((pl) => gap(pl) >= z.radius * c.minSpacingRatio);
    if (good.length) return good[Math.floor(this.rng() * good.length)];
    if (!fallback) return null;
    let best: LatLng = this.randomIn(z, c.edgeMarginRatio);
    for (let i = 0; i < 30; i++) {
      const q = this.randomIn(z, c.edgeMarginRatio);
      if (gap(q) > gap(best)) best = q;
    }
    return { ...best, key: `gen:${uid()}`, name: 'Point de passage' };
  }

  private addMission() {
    const m = this.s.match!;
    const pl = this.pickPlace(m.missions, true)!;
    m.missions.push({ id: uid(), key: pl.key, place: pl.name, lat: pl.lat, lng: pl.lng, riddle: makeRiddle(this.rng, m.missions.at(-1)?.riddle.kind), solvedBy: [], retry: {} });
  }

  private mission(id: string) {
    return this.s.match!.missions.find((x) => x.id === id) ?? fail(`${NAMES.mission} introuvable.`);
  }

  private answer(p: Player, id: string, choice: number) {
    const mi = this.mission(id);
    const now = this.s.now;
    if (!this.canAct(p)) fail('Tu ne peux pas agir pour le moment.');
    if (mi.solvedBy.includes(p.id)) fail('Tu as déjà résolu cette énigme.');
    if (distance(p.pos!, mi) > this.cfg.missions.radius) fail(`Approche-toi à moins de ${this.cfg.missions.radius} m.`);
    if ((mi.retry[p.id] ?? 0) > now) fail('Patiente un instant avant de réessayer.');
    if (choice !== mi.riddle.answer) {
      mi.retry[p.id] = now + sec(this.cfg.missions.retrySec);
      this.hooks.send(p.key, { t: 'answer', mission: id, correct: false });
      return;
    }
    mi.solvedBy.push(p.id);
    p.solved++;
    let reward: 'recharged' | 'reserve' | 'none' = 'none';
    if (p.smallReadyAt > now) { p.smallReadyAt = 0; reward = 'recharged'; }
    else if (p.reserve < this.cfg.missions.maxReserve) { p.reserve++; reward = 'reserve'; }
    this.log(`${p.name} résout une énigme (${mi.place})`);
    this.hooks.send(p.key, { t: 'answer', mission: id, correct: true, reward });
  }

  private report(p: Player, id: string) {
    const mi = this.mission(id);
    const m = this.s.match!;
    if (p.reports >= this.cfg.missions.maxReports) fail('Tu as déjà signalé plusieurs lieux.');
    p.reports++;
    if (!mi.key.startsWith('gen:')) this.hooks.reportPlace(mi.key);
    m.places = m.places.filter((pl) => pl.key !== mi.key);
    m.missions = m.missions.filter((x) => x !== mi);
    this.addMission();
    this.emit(p, 'info', 'Merci. Ce lieu est retiré et remplacé.');
  }

  // ---------- Messages ----------
  private emit(p: Player, kind: AlertKind, text: string) {
    if (p.connected && !p.left) this.hooks.send(p.key, { t: 'event', event: { kind, text } satisfies GameEvent });
  }
  private broadcast(kind: AlertKind, text: string) { for (const p of this.active) this.emit(p, kind, text); }
  private team(t: Team, kind: AlertKind, text: string) { for (const p of this.active) if (p.team === t) this.emit(p, kind, text); }
  private log(text: string) {
    const m = this.s.match!;
    m.log.push({ at: Math.round((this.s.now - m.startedAt) / 1000), text });
  }

  // ---------- Vocal ----------
  voiceChannel(key: string): { channel: string; slot: number; id: string; name: string } | null {
    const p = this.member(key);
    if (!p) return null;
    const channel = this.s.phase === 'playing' ? p.team! : 'all';
    return { channel, slot: p.slot, id: p.id, name: p.name };
  }
  listeners(channel: string): string[] {
    return this.active.filter((p) => p.connected && this.voiceChannel(p.key)?.channel === channel).map((p) => p.key);
  }
  keys() { return this.active.map((p) => p.key); }

  // ---------- Vue filtrée par joueur ----------
  /** Seul point de sortie de l'état vers un client. Tout y est construit champ par champ. */
  view(key: string): RoomView | null {
    const me = this.member(key);
    if (!me) return null;
    const s = this.s;
    return {
      code: s.code, phase: s.phase, now: s.now, speed: s.speed, you: me.id, isHost: me.id === s.hostId,
      settings: { ...s.settings }, center: s.center,
      players: s.players.map((p) => ({
        id: p.id, name: p.name, host: p.id === s.hostId, connected: p.connected, ready: p.ready, volunteer: p.volunteer,
        team: p.team, initialTeam: p.initialTeam, agent: p.agent, safety: p.safetyAt !== null, left: p.left,
        converting: p.convertAt !== null, captures: p.captures, solved: p.solved, capturedAt: p.capturedAt,
      })),
      huntersNeeded: hunterCount(this.active.length, this.cfg),
      blockers: this.blockers(),
      game: s.phase === 'playing' ? this.gameView(me) : null,
      result: s.result,
    };
  }

  private visibleTo(me: Player, q: Player): boolean {
    if (q.team === me.team) return true;
    if (q.convertAt !== null) return false;
    if (q.out) return true;
    if (this.on(q, 'revealed')) return true;
    return q.team === 'hunter' ? this.teamOn('revealHunters') : this.teamOn('revealRunners');
  }

  private gameView(me: Player): GameView {
    const m = this.s.match!;
    const c = this.cfg;
    const team = me.team!;
    const markers: MarkerView[] = [];
    for (const q of this.active) {
      if (!q.pos || !this.visibleTo(me, q)) continue;
      markers.push({ id: q.id, name: q.name, team: q.team!, lat: q.pos.lat, lng: q.pos.lng, self: q === me, enemy: q.team !== team, connected: q.connected, converting: q.convertAt !== null });
    }
    const next = m.plan[m.stage];
    let contact: ContactView | null = null;
    const ct = m.contacts.find((x) => x.runner === me.id || x.hunters.includes(me.id));
    if (ct && me.pos) {
      const foes = (team === 'runner' ? ct.hunters : [ct.runner]).map((id) => this.byId(id)!);
      const n = this.nearest(me.pos, foes);
      contact = { startedAt: ct.startedAt, endsAt: ct.startedAt + sec(c.contact.maxSec), others: foes.map((f) => f.name), dir: n ? compass8(bearing(me.pos, n.p.pos!)) : 0 };
    }
    const canAct = this.canAct(me);
    const missions: MissionView[] = m.missions.map((mi) => {
      const solved = mi.solvedBy.includes(me.id);
      const inRange = !!me.pos && distance(me.pos, mi) <= c.missions.radius;
      return {
        id: mi.id, place: mi.place, lat: mi.lat, lng: mi.lng, solved, inRange, retryAt: mi.retry[me.id] ?? 0,
        riddle: inRange && !solved && canAct ? { kind: mi.riddle.kind, prompt: mi.riddle.prompt, choices: mi.riddle.choices } : null,
      };
    });
    const effects: EffectView[] = [];
    const fx = (f: Fx, label: string, good = true) => { if (this.on(me, f)) effects.push({ label, until: me.fx[f]!, good }); };
    fx('veil', 'Voile'); fx('stealth', 'Pas feutré'); fx('listen', 'Ouïe fine'); fx('blaze', 'Embrasement'); fx('revealed', 'Piégé : visible', false);
    const tfx = (f: TeamFx, label: string, owner: Team, secret = false) => {
      if (this.teamOn(f) && (!secret || owner === team)) effects.push({ label, until: m.fx[f]!, good: owner === team });
    };
    tfx('fog', 'Brouillard', 'hunter'); tfx('revealHunters', 'Grand écho', 'runner'); tfx('revealRunners', 'Résonance', 'hunter'); tfx('invert', 'Hallucination', 'hunter', true);
    if (team === 'runner' && m.nappe) effects.push({ label: 'Nappe prête', until: null, good: true });
    if (team === 'runner' && m.illusion) effects.push({ label: 'Illusion prête', until: null, good: true });

    return {
      startedAt: m.startedAt, huntAt: m.huntAt, endsAt: m.endsAt, hunting: m.hunting,
      zone: { ...m.zone },
      nextZone: next && m.announced ? { ...next } : null,
      nextShrinkAt: next?.at ?? null,
      shrinksDone: m.stage,
      nextScanAt: m.nextScanAt < m.endsAt ? m.nextScanAt : null,
      runnersLeft: this.runners.length,
      me: {
        team, agent: me.agent!, pos: me.pos, outOfZone: me.out, convertAt: me.convertAt, shieldUntil: me.shieldUntil,
        smallReadyAt: me.smallReadyAt, reserve: me.reserve, ultimateUsed: me.ultimateUsed, canAct,
      },
      markers,
      sectors: team === 'hunter' ? m.sectors : [],
      heat: team === 'hunter' && canAct ? this.heatFor(me) : null,
      alert: team === 'runner' ? this.alertFor(me) : null,
      alertRadius: team === 'runner' ? Math.round(this.alertRadius(me)) : null,
      contactRadius: team === 'hunter' ? this.contactRadius(me) : c.contact.radius,
      contact,
      missions,
      traps: m.traps.filter((t) => t.team === team).map((t) => ({ id: t.id, kind: t.kind, lat: t.lat, lng: t.lng, until: t.until })),
      effects,
    };
  }
}
