import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defaultConfig as cfg, hunterCount, mergeConfig } from '../../shared/config';
import { AGENT_IDS, type AgentId } from '../../shared/content';
import { distance, offset, type LatLng } from '../../shared/geo';
import type { ClientMsg, Replay, ServerMsg } from '../../shared/protocol';
import { decodeMulaw, encodeMulaw, VoiceEncoder } from '../../shared/voice';
import { Room, assignTeams } from '../src/game';
import { makeRiddle } from '../src/riddles';
import { Store } from '../src/store';
import { parsePlaces } from '../src/places';

const C: LatLng = { lat: 48.85, lng: 2.35 };
const at = (m: number, b = 0) => offset(C, m, b);
function seeded(seed = 42) { return () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296); }

function lobby(n: number, conf = cfg) {
  const msgs: { key: string; msg: ServerMsg }[] = [];
  const done: Replay[] = [];
  const bans = new Set<string>();
  const room = new Room(conf, {
    send: (key, msg) => msgs.push({ key, msg }), finished: (r) => done.push(r),
    reportPlace: (k) => bans.add(k), isBanned: (k) => bans.has(k),
  }, { code: 'ABCDE', now: 1_000_000 }, seeded());
  const keys = Array.from({ length: n }, (_, i) => `k${i}`);
  for (const k of keys) room.join(k, `J${k}`);
  const cmd = (k: string, m: ClientMsg) => room.handle(k, m);
  return { room, keys, msgs, done, bans, cmd };
}

/** k0 (et suivants) sont Veilleurs. */
function game(n = 3, agents: AgentId[] = [], conf = cfg) {
  const g = lobby(n, conf);
  const { room, keys, cmd } = g;
  cmd('k0', { t: 'zone', center: C });
  keys.forEach((k, i) => { if (i < hunterCount(n)) cmd(k, { t: 'volunteer', on: true }); cmd(k, { t: 'ready', on: true }); });
  cmd('k0', { t: 'formTeams' });
  keys.forEach((k, i) => { cmd(k, { t: 'agent', agent: agents[i] ?? 'echo' }); cmd(k, { t: 'safety', on: true }); });
  cmd('k0', { t: 'start' });
  const pos = (k: string, p: LatLng) => cmd(k, { t: 'pos', ...p });
  const adv = (s: number) => { for (let i = 0; i < s; i++) room.tick(1000); };
  const v = (k: string) => room.view(k)!.game!;
  keys.forEach((k, i) => pos(k, i < hunterCount(n) ? C : at(400, i * 40)));
  return { ...g, pos, adv, v, hunt: () => adv(conf.game.headStartSec) };
}

test('nombre de Veilleurs : arrondi de joueurs/5, minimum 1', () => {
  assert.deepEqual([2, 3, 5, 7, 8, 10, 12, 13, 20].map((n) => hunterCount(n)), [1, 1, 1, 1, 2, 2, 2, 3, 4]);
});

test('volontaires prioritaires, surplus et manquants tirés au sort', () => {
  const mk = (n: number, vol: number) => Array.from({ length: n }, (_, i) => ({ i, volunteer: i < vol }));
  const r = seeded(1);
  assert.deepEqual([...assignTeams(mk(10, 1), cfg, r)].filter((p) => p.volunteer).length, 1);
  assert.equal(assignTeams(mk(10, 1), cfg, r).size, 2);
  const winners = new Set<number>();
  for (let i = 0; i < 50; i++) {
    const h = [...assignTeams(mk(10, 5), cfg, r)];
    assert.ok(h.every((p) => p.volunteer));
    h.forEach((p) => winners.add(p.i));
  }
  assert.equal(winners.size, 5);
});

test('le lancement est bloqué tant que les conditions manquent', () => {
  const { room, cmd } = lobby(1);
  assert.throws(() => cmd('k0', { t: 'formTeams' }), /au moins 2/);
  room.join('k1', 'Bob');
  assert.throws(() => cmd('k0', { t: 'formTeams' }), /zone/);
  cmd('k0', { t: 'zone', center: C });
  assert.throws(() => cmd('k0', { t: 'formTeams' }), /prêts/);
  assert.throws(() => cmd('k1', { t: 'agent', agent: 'echo' }));
  cmd('k0', { t: 'ready', on: true }); cmd('k1', { t: 'ready', on: true });
  assert.throws(() => cmd('k1', { t: 'formTeams' }), /hôte/);
  cmd('k0', { t: 'formTeams' });
  assert.throws(() => room.join('k2', 'Zoé'), /commencé/);
  assert.throws(() => cmd('k0', { t: 'start' }), /agent/);
  for (const k of ['k0', 'k1']) cmd(k, { t: 'agent', agent: 'brume' });
  assert.throws(() => cmd('k0', { t: 'start' }), /consignes/);
  room.s.players.forEach((p) => (p.team = 'runner'));
  assert.throws(() => cmd('k0', { t: 'start' }), /équilibrés/);
});

test('réglages bornés, exclusion, départ pendant la sélection', () => {
  const { room, cmd } = lobby(3);
  assert.throws(() => cmd('k0', { t: 'settings', settings: { durationMin: 90 } }));
  assert.throws(() => cmd('k1', { t: 'settings', settings: { durationMin: 20 } }));
  cmd('k0', { t: 'settings', settings: { durationMin: 20, scanEveryMin: 2, zoneDiameter: 300 } });
  cmd('k0', { t: 'kick', id: room.view('k2')!.you });
  assert.throws(() => room.join('k2', 'x'), /exclu/);
  cmd('k0', { t: 'zone', center: C });
  cmd('k0', { t: 'ready', on: true }); cmd('k1', { t: 'ready', on: true });
  cmd('k0', { t: 'formTeams' });
  cmd('k1', { t: 'leave' });
  assert.equal(room.s.phase, 'lobby');
});

test('avance, premier balayage et rythme des balayages', () => {
  const { v, adv, pos, hunt, room } = game(2);
  assert.equal(v('k0').zone.radius, 500);
  pos('k1', at(10));
  assert.equal(v('k1').contact, null);
  assert.equal(v('k0').heat, null);
  pos('k1', at(300));
  hunt();
  const s = v('k0').sectors;
  assert.equal(s.length, 1);
  assert.ok(distance(s[0], at(300)) <= s[0].radius);
  assert.equal(v('k1').sectors.length, 0);
  adv(239);
  assert.equal(v('k0').sectors[0].id, s[0].id);
  adv(1);
  assert.notEqual(v('k0').sectors[0].id, s[0].id);
  assert.equal(room.s.phase, 'playing');
});

test('indices de proximité et alerte directionnelle', () => {
  const { v, pos, hunt } = game(2);
  hunt();
  const heat = (d: number) => { pos('k1', at(d, 90)); return v('k0').heat; };
  assert.deepEqual([300, 200, 120, 60].map(heat), ['none', 'cold', 'warm', 'hot']);
  assert.equal(v('k1').alert!.dir, 6); // le Veilleur est à l'ouest
  heat(200);
  assert.equal(v('k1').alert, null);
});

test('aucune position adverse sans droit ; coéquipiers visibles ; hors zone visible', () => {
  const { v, pos, hunt, room } = game(3);
  hunt();
  const secret = at(333.3, 123);
  pos('k1', secret);
  assert.equal(v('k0').markers.length, 1);
  assert.equal(v('k1').markers.length, 2);
  assert.ok(!JSON.stringify(room.view('k0')).includes(String(secret.lat)));
  const hid = at(77.7, 200);
  pos('k0', hid);
  assert.ok(!JSON.stringify(room.view('k1')).includes(String(hid.lat)));
  pos('k0', C);
  assert.ok(!JSON.stringify(room.view('k0')).includes('"k1"'));
  pos('k1', at(600));
  assert.ok(v('k1').me.outOfZone);
  assert.equal(v('k0').markers.filter((m) => m.enemy).length, 1);
  pos('k1', at(20));
  assert.ok(v('k0').contact);
  assert.equal(v('k0').markers.length, 1);
  assert.ok(!JSON.stringify(room.view('k0')).includes(String(at(20).lat)));
});

test('contact : sortie par éloignement, délai de 60 s et abri', () => {
  const { v, pos, hunt, adv, cmd } = game(2);
  hunt();
  assert.throws(() => cmd('k1', { t: 'capture' }), /Face-à-face/);
  pos('k1', at(39));
  assert.ok(v('k1').contact);
  assert.throws(() => cmd('k0', { t: 'capture' }));
  pos('k1', at(50));
  assert.ok(v('k1').contact, 'marge de tolérance');
  pos('k1', at(60));
  assert.equal(v('k1').contact, null);
  pos('k1', at(10));
  assert.equal(v('k1').contact, null, 'protégé');
  adv(cfg.contact.escapeShieldSec);
  assert.ok(v('k1').contact);
  adv(59);
  assert.ok(v('k1').contact);
  adv(1);
  assert.equal(v('k1').contact, null);
  adv(cfg.contact.timeoutShieldSec - 1);
  assert.equal(v('k1').contact, null);
  adv(1);
  assert.ok(v('k1').contact);
});

test('capture, bascule après 30 s, même agent, victoire des Veilleurs', () => {
  const { v, pos, hunt, adv, cmd, room, done } = game(3, ['echo', 'silex', 'brume']);
  hunt();
  pos('k1', at(20));
  cmd('k1', { t: 'capture' });
  assert.equal(v('k1').me.team, 'hunter');
  assert.equal(v('k1').me.agent, 'silex');
  assert.equal(v('k1').me.canAct, false);
  assert.throws(() => cmd('k1', { t: 'power', slot: 'small' }));
  assert.equal(v('k2').markers.length, 1);
  adv(29);
  assert.ok(v('k1').me.convertAt);
  adv(1);
  assert.ok(v('k1').me.canAct);
  pos('k2', at(25));
  cmd('k2', { t: 'capture' });
  assert.equal(room.s.result!.winner, 'hunter');
  assert.equal(room.s.result!.reason, 'allCaptured');
  assert.equal(done[0].players.filter((p) => p.capturedAt !== null).length, 2);
});

test('trois rétrécissements annoncés puis victoire des Lucioles', () => {
  const { v, adv, hunt, room, msgs } = game(2);
  hunt();
  const radii = [v('k0').zone.radius];
  for (let i = 0; i < 3; i++) {
    const t = v('k0').nextShrinkAt!;
    room.s.now = t - 100000;
    adv(1);
    assert.equal(v('k0').nextZone, null);
    adv(10);
    const nz = v('k0').nextZone!;
    const z = v('k0').zone;
    assert.ok(distance(nz, z) + nz.radius <= z.radius + 0.5);
    room.s.now = t - 500;
    adv(1);
    radii.push(v('k0').zone.radius);
    for (const m of v('k0').missions) assert.ok(distance(m, v('k0').zone) <= v('k0').zone.radius);
  }
  assert.deepEqual(radii, [500, 375, 275, 175]);
  assert.equal(msgs.filter((m) => m.key === 'k1' && m.msg.t === 'event' && m.msg.event.kind === 'shrinkSoon').length, 3);
  room.s.now = v('k0').endsAt;
  adv(1);
  assert.equal(room.s.result!.winner, 'runner');
});

test('abandons, transfert d’hôte, arrêt et revanche', () => {
  let g = game(3);
  g.cmd('k0', { t: 'leave' });
  assert.ok(g.room.view('k1')!.isHost);
  assert.equal(g.room.s.result!.reason, 'huntersLeft');
  g = game(3);
  g.cmd('k1', { t: 'leave' });
  assert.equal(g.room.s.phase, 'playing');
  g.cmd('k2', { t: 'leave' });
  assert.equal(g.room.s.result!.reason, 'runnersLeft');
  g = game(3);
  g.room.setConnected('k1', false);
  g.adv(200);
  assert.equal(g.v('k2').markers.length, 2, 'dernière position conservée');
  assert.throws(() => g.cmd('k2', { t: 'stop' }));
  g.cmd('k0', { t: 'stop' });
  assert.equal(g.room.s.result!.winner, null);
  g.cmd('k2', { t: 'rematch' });
  assert.equal(g.room.s.phase, 'lobby');
  assert.deepEqual(g.room.s.center, C);
});

test('balises : distance, réessai, recharge, signalement', () => {
  const { room, v, pos, hunt, adv, cmd, bans } = game(2);
  room.setPlaces(Array.from({ length: 40 }, (_, i) => ({ key: `osm:node/${i}`, name: `Lieu ${i}`, ...at(100 + (i % 6) * 60, i * 47) })));
  hunt();
  const m = room.s.match!.missions;
  assert.equal(m.length, 5);
  assert.ok(m.every((x) => x.key.startsWith('osm:')));
  const mi = m[0];
  pos('k1', offset(mi, 100, 0));
  assert.equal(v('k1').missions[0].riddle, null);
  assert.throws(() => cmd('k1', { t: 'answer', mission: mi.id, choice: 0 }), /Approche/);
  pos('k1', mi);
  assert.ok(!JSON.stringify(v('k1').missions[0]).includes('answer'));
  cmd('k1', { t: 'power', slot: 'small' });
  cmd('k1', { t: 'power', slot: 'ultimate' });
  cmd('k1', { t: 'answer', mission: mi.id, choice: (mi.riddle.answer + 1) % 4 });
  assert.throws(() => cmd('k1', { t: 'answer', mission: mi.id, choice: mi.riddle.answer }), /Patiente/);
  adv(5);
  cmd('k1', { t: 'answer', mission: mi.id, choice: mi.riddle.answer });
  assert.ok(v('k1').me.smallReadyAt <= room.s.now);
  assert.ok(v('k1').me.ultimateUsed, 'le pouvoir fort ne se recharge pas');
  assert.throws(() => cmd('k1', { t: 'answer', mission: mi.id, choice: mi.riddle.answer }));
  cmd('k1', { t: 'report', mission: m[1].id });
  assert.equal(bans.size, 1);
  assert.equal(v('k1').missions.length, 5);
  assert.ok(room.s.match!.missions.every((x) => !bans.has(x.key)));
});

test('les 16 pouvoirs fonctionnent et respectent leurs limites', () => {
  for (const a of AGENT_IDS) {
    const g = game(3, [a, a, 'echo']);
    assert.throws(() => g.cmd('k1', { t: 'power', slot: 'small' }), /début/);
    g.hunt();
    for (const k of ['k1', 'k0']) {
      g.cmd(k, { t: 'power', slot: 'small' });
      assert.throws(() => g.cmd(k, { t: 'power', slot: 'small' }), /recharge/);
      g.cmd(k, { t: 'power', slot: 'ultimate' });
      assert.throws(() => g.cmd(k, { t: 'power', slot: 'ultimate' }), /déjà/);
    }
    g.adv(cfg.powers.smallCooldownSec);
    g.cmd('k0', { t: 'power', slot: 'small' });
  }
});

test('effets des pouvoirs', () => {
  let g = game(2, ['echo', 'brume']);
  g.hunt();
  g.cmd('k1', { t: 'power', slot: 'ultimate' });
  g.adv(240);
  assert.equal(g.v('k0').sectors.length, 0);
  g.cmd('k0', { t: 'power', slot: 'ultimate' });
  assert.equal(g.v('k0').markers.length, 2);
  g.adv(20);
  assert.equal(g.v('k0').markers.length, 1);

  g = game(2, ['silex', 'silex']);
  g.hunt();
  g.cmd('k1', { t: 'power', slot: 'small' });
  assert.equal(g.v('k0').traps.length, 0);
  g.pos('k1', at(300, 200));
  g.pos('k0', at(400, 40));
  assert.equal(g.v('k1').markers.length, 2);
  g.pos('k0', at(300, 200));
  assert.ok(g.v('k1').contact);
  g.cmd('k1', { t: 'power', slot: 'ultimate' });
  assert.equal(g.v('k1').contact, null);
  g.cmd('k0', { t: 'power', slot: 'ultimate' });
  assert.ok(g.v('k1').contact, 'Embrasement annule l’abri');

  g = game(2, ['brume', 'mirage']);
  g.hunt();
  g.pos('k1', at(60));
  g.cmd('k1', { t: 'power', slot: 'small' });
  g.pos('k1', at(450));
  assert.equal(g.v('k0').heat, 'hot');
  g.pos('k1', at(100));
  g.cmd('k0', { t: 'power', slot: 'small' });
  assert.equal(g.v('k1').alert, null);
});

test('énigmes valides', () => {
  const r = seeded(7);
  for (let i = 0; i < 2000; i++) {
    const q = makeRiddle(r);
    assert.equal(q.choices.length, 4, q.prompt);
    assert.equal(new Set(q.choices).size, 4);
    assert.ok(q.answer >= 0 && q.answer < 4);
  }
});

test('historique : accès réservé, 30 jours, effacement, persistance', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'traque-'));
  const g = game(2);
  g.adv(30);
  g.cmd('k0', { t: 'stop' });
  const rep = g.done[0];
  const store = new Store(dir, cfg);
  store.save(rep, { [rep.players[0].id]: 'A', [rep.players[1].id]: 'B' });
  const again = new Store(dir, cfg);
  assert.equal(again.history('A').length, 1);
  assert.equal(again.replay(rep.id, 'Z'), null);
  again.erase('A');
  assert.equal(again.history('A').length, 0);
  const left = again.replay(rep.id, 'B')!;
  assert.equal(left.players[0].track.length, 0);
  assert.ok(!JSON.stringify(left).includes('Jk0'));
  again.purge(Date.now() + 31 * 86400000);
  assert.equal(again.history('B').length, 0);
  assert.equal(fs.readdirSync(path.join(dir, 'games')).length, 0);
});

test('configuration, codec vocal et lieux OSM', () => {
  assert.equal(mergeConfig(cfg, { contact: { maxSec: 30 } }).contact.maxSec, 30);
  assert.equal(mergeConfig(cfg, { contact: { maxSec: 30 } }).contact.radius, 40);
  for (const x of [-0.8, -0.1, 0, 0.05, 0.5]) assert.ok(Math.abs(decodeMulaw(Uint8Array.of(encodeMulaw(x)))[0] - x) < 0.04);
  let frames = 0;
  new VoiceEncoder(12000, 1200, () => frames++).push(new Float32Array(48000), 48000);
  assert.ok(frames >= 9);
  const pl = parsePlaces([{ type: 'node', id: 1, lat: 1, lon: 2, tags: { amenity: 'fountain' } }, { type: 'way', id: 2, center: { lat: 1, lon: 2 }, tags: { leisure: 'garden', access: 'private' } }]);
  assert.deepEqual(pl.map((p) => p.name), ['Fontaine']);
});
