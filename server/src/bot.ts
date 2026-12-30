import { AGENT_IDS } from '../../shared/content';
import { bearing, distance, moveToward, offset, type LatLng } from '../../shared/geo';
import type { RoomView } from '../../shared/protocol';
import { TestClient } from './client';

const BOT_NAMES = ['Camille', 'Noé', 'Inès', 'Malo', 'Jade', 'Sacha', 'Lou', 'Yanis', 'Zoé', 'Timéo', 'Lina', 'Hugo', 'Maëlle', 'Rayan', 'Chloé', 'Nino', 'Elsa', 'Adam', 'Rose', 'Gabin'];
let counter = 0;

/** Joueur simulé pour le développement. Il ne connaît que sa propre vue filtrée. */
export async function spawnBot(url: string, code: string, opts: { name?: string; captureChance?: number; speed?: number } = {}) {
  const i = counter++;
  const c = await new TestClient(url, opts.name ?? BOT_NAMES[i % BOT_NAMES.length]).connect();
  let pos: LatLng | null = null;
  let goal: LatLng | null = null;
  let last = Date.now();
  let pending = '';
  const once = (k: string, f: () => void) => { if (pending !== k) { pending = k; f(); } };
  const stop = () => { clearInterval(timer); c.close(); };

  c.onMsg = (m) => { if (m.t === 'left' && m.reason) stop(); };
  c.onState = (v: RoomView) => {
    const me = v.players.find((p) => p.id === v.you)!;
    if (v.phase !== 'playing' && v.players.filter((p) => p.connected).length <= 1 && v.players.length <= 1) { c.send({ t: 'leave' }); stop(); return; }
    if (v.phase === 'lobby') {
      pos = null; goal = null;
      if (!me.ready) once(`ready${v.players.length}${Math.floor(v.now / 5000)}`, () => c.send({ t: 'ready', on: true }));
    } else if (v.phase === 'selection') {
      if (!me.agent) once('agent', () => { c.send({ t: 'agent', agent: AGENT_IDS[i % 4] }); c.send({ t: 'safety', on: true }); });
      else if (!me.safety) once('safety', () => c.send({ t: 'safety', on: true }));
    }
  };

  const timer = setInterval(() => {
    const v = c.view;
    const now = Date.now();
    const dt = (now - last) / 1000;
    last = now;
    if (!v || v.phase !== 'playing' || !v.game || !v.center) return;
    const g = v.game;
    if (!pos) { pos = offset(v.center, 10 + Math.random() * 20, Math.random() * 360); goal = offset(v.game.zone, v.game.zone.radius * 0.7, (i * 137) % 360); }
    const zone = g.nextZone ?? g.zone;
    const wander = () => offset(zone, zone.radius * (0.3 + Math.random() * 0.55), Math.random() * 360);
    const step = (opts.speed ?? 3) * dt * Math.min(v.speed, 6);
    if (g.me.team === 'runner') {
      if (g.contact) {
        if (v.now - g.contact.startedAt > 15000 && Math.random() < (opts.captureChance ?? 0.04)) c.send({ t: 'capture' });
      } else {
        if (g.alert && Math.random() < 0.3) {
          const away = offset(pos, 150, g.alert.dir * 45 + 180 + (Math.random() * 60 - 30));
          goal = distance(away, zone) < zone.radius * 0.9 ? away : wander();
        }
        if (!goal || distance(pos, goal) < 5 || distance(goal, zone) > zone.radius) goal = wander();
        pos = moveToward(pos, goal, step);
      }
    } else if (g.hunting && !g.me.convertAt && !g.contact) {
      const enemy = g.markers.find((m) => m.enemy);
      const target = enemy ?? [...g.sectors].sort((a, b) => distance(a, pos!) - distance(b, pos!))[0];
      if (enemy) goal = enemy;
      else if (target && (!goal || distance(goal, target) > (target as { radius: number }).radius)) goal = offset(target, (target as { radius: number }).radius * Math.random() * 0.8, Math.random() * 360);
      else if (!goal || distance(pos, goal) < 5) goal = target ? offset(target, 60, bearing(target, pos) + 120) : wander();
      pos = moveToward(pos, goal!, step * 1.2);
    }
    if (g.me.canAct && v.now - g.huntAt > 60000 && Math.random() < 0.006) c.send({ t: 'power', slot: Math.random() < 0.85 ? 'small' : 'ultimate' });
    c.send({ t: 'pos', lat: pos.lat, lng: pos.lng });
  }, 1000);
  c.ws.on('close', () => clearInterval(timer));
  c.send({ t: 'join', code });
  return c;
}
