import fs from 'node:fs';
import path from 'node:path';
import type { GameConfig } from '../../shared/config';
import type { HistoryEntry, Replay } from '../../shared/protocol';
import type { RoomState } from './game';

interface Stored { replay: Replay; keys: Record<string, string> }
const DAY = 86400000;

/** Stockage simple : un fichier JSON par partie terminée. */
export class Store {
  private games = new Map<string, Stored>();
  private bans: Record<string, number> = {};
  private dir: string | null;

  constructor(dir: string | null, private cfg: GameConfig) {
    this.dir = dir;
    if (!dir) return;
    fs.mkdirSync(path.join(dir, 'games'), { recursive: true });
    for (const f of fs.readdirSync(path.join(dir, 'games'))) {
      if (!f.endsWith('.json')) continue;
      const g = this.read<Stored>(`games/${f}`);
      if (g) this.games.set(g.replay.id, g);
    }
    this.bans = this.read('bans.json') ?? {};
    this.purge();
  }

  private read<T>(f: string): T | null {
    if (!this.dir) return null;
    try { return JSON.parse(fs.readFileSync(path.join(this.dir, f), 'utf8')); } catch { return null; }
  }
  private write(f: string, data: unknown) {
    if (!this.dir) return;
    const file = path.join(this.dir, f);
    fs.writeFileSync(file + '.tmp', JSON.stringify(data));
    fs.renameSync(file + '.tmp', file);
  }
  private drop(id: string) {
    this.games.delete(id);
    if (this.dir) fs.rmSync(path.join(this.dir, 'games', `${id}.json`), { force: true });
  }

  save(replay: Replay, keys: Record<string, string>) {
    const g = { replay, keys };
    this.games.set(replay.id, g);
    this.write(`games/${replay.id}.json`, g);
  }

  purge(now = Date.now()) {
    for (const [id, g] of this.games) if (now - g.replay.endedAt > this.cfg.history.retentionDays * DAY) this.drop(id);
    const before = Object.keys(this.bans).length;
    for (const k of Object.keys(this.bans)) if (this.bans[k] < now) delete this.bans[k];
    if (Object.keys(this.bans).length !== before) this.write('bans.json', this.bans);
  }

  private mine(g: Stored, key: string) { return Object.keys(g.keys).find((id) => g.keys[id] === key); }

  history(key: string): HistoryEntry[] {
    this.purge();
    const out: HistoryEntry[] = [];
    for (const g of this.games.values()) {
      const id = this.mine(g, key);
      if (!id) continue;
      const r = g.replay;
      const p = r.players.find((x) => x.id === id)!;
      const team = p.capturedAt !== null ? 'hunter' : p.initialTeam;
      out.push({
        id: r.id, endedAt: r.endedAt, durationSec: r.durationSec, winner: r.winner, reason: r.reason, players: r.players.length,
        team, initialTeam: p.initialTeam, agent: p.agent, won: r.winner === team, captures: p.captures,
      });
    }
    return out.sort((a, b) => b.endedAt - a.endedAt).slice(0, this.cfg.history.maxEntries);
  }

  replay(id: string, key: string): Replay | null {
    this.purge();
    const g = this.games.get(id);
    const me = g && this.mine(g, key);
    return g && me ? { ...g.replay, you: me } : null;
  }

  erase(key: string) {
    for (const [id, g] of [...this.games]) {
      const pid = this.mine(g, key);
      if (!pid) continue;
      delete g.keys[pid];
      if (!Object.keys(g.keys).length) { this.drop(id); continue; }
      const p = g.replay.players.find((x) => x.id === pid)!;
      g.replay.events = g.replay.events.filter((e) => !e.text.includes(p.name));
      p.name = 'Joueur effacé';
      p.track = [];
      this.write(`games/${id}.json`, g);
    }
  }

  ban(key: string) {
    this.bans[key] = Date.now() + this.cfg.missions.reportBanDays * DAY;
    this.write('bans.json', this.bans);
  }
  isBanned(key: string) { return (this.bans[key] ?? 0) > Date.now(); }

  saveRooms(rooms: RoomState[]) { this.write('rooms.json', { at: Date.now(), rooms }); }
  loadRooms(): RoomState[] {
    const d = this.read<{ at: number; rooms: RoomState[] }>('rooms.json');
    return d && Date.now() - d.at < 15 * 60000 ? d.rooms : [];
  }
}
