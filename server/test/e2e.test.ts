import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defaultConfig, mergeConfig } from '../../shared/config';
import { moveToward, offset, type LatLng } from '../../shared/geo';
import { VOICE_FRAME } from '../../shared/protocol';
import { startServer } from '../src/server';
import { TestClient } from '../src/client';
import { setupGame, sleep } from './helpers';

const C = { lat: 45.76, lng: 4.83 };
const config = mergeConfig(defaultConfig, {
  game: { tickMs: 50, headStartSec: 1, convertSec: 1, trackEverySec: 0.1 },
  contact: { maxSec: 3, timeoutShieldSec: 1, escapeShieldSec: 1 },
  missions: { retrySec: 0.1 },
});
const frame = Buffer.concat([Buffer.from([VOICE_FRAME]), Buffer.alloc(600, 0x55)]);
const places = async () => Array.from({ length: 30 }, (_, i) => ({ key: `osm:node/${i}`, name: `Fontaine ${i}`, ...offset(C, 150 + (i % 5) * 50, i * 61) }));

test('partie complète à 8 clients sur WebSocket', async () => {
  const srv = await startServer({ port: 0, config, places });
  try {
    const cs = await setupGame(srv.url, 8, 2, C);
    const [h1, h2, ...rs] = cs;
    assert.equal(cs.filter((c) => c.me.team === 'hunter').length, 2);
    cs.forEach((c) => (c.keepRaw = true));
    const where = new Map<TestClient, LatLng>();
    const go = (c: TestClient, p: LatLng) => { where.set(c, p); c.send({ t: 'pos', ...p }); };
    go(h1, C); go(h2, offset(C, 5, 0));
    rs.forEach((c, i) => go(c, offset(C, 380 + i * 3.3, i * 60 + 7)));

    // Talkie limité à l'équipe
    const sp = rs[1].next('speaker');
    rs[0].send({ t: 'talk', on: true });
    assert.equal((await sp).name, rs[0].name);
    rs[0].ws.send(frame);
    await sleep(150);
    assert.equal(rs[1].voice.length, 1);
    assert.equal(h1.voice.length, 0);
    rs[0].send({ t: 'talk', on: false });

    await h1.until((v) => v.game!.sectors.length === 6, 'balayage');
    for (const r of rs) for (const raw of h1.raw) assert.ok(!raw.includes(String(where.get(r)!.lat)), 'fuite de position');

    // Énigme
    const room = [...srv.rooms.values()][0];
    const mi = room.s.match!.missions.find((m) => Math.hypot(m.lat - C.lat, (m.lng - C.lng) * 0.7) > 0.0015) ?? room.s.match!.missions[0];
    const solver = rs[5];
    go(h1, offset(mi, 200, 0)); go(h2, offset(mi, 200, 0));
    go(solver, { lat: mi.lat, lng: mi.lng });
    await solver.until((v) => !!v.game!.missions.find((m) => m.id === mi.id)!.riddle);
    solver.send({ t: 'power', slot: 'small' });
    const ans = solver.next('answer');
    solver.send({ t: 'answer', mission: mi.id, choice: mi.riddle.answer });
    assert.equal((await ans).reward, 'recharged');

    // Reconnexion
    rs[4].close();
    await rs[3].until((v) => v.players.some((p) => !p.connected), 'déconnexion');
    await rs[4].connect();
    await rs[4].until((v) => v.phase === 'playing' && !!v.game!.me.pos, 'reconnexion');

    // Contact échappé
    go(h1, offset(C, 300, 270)); go(h2, offset(C, 300, 270));
    rs.forEach((c, i) => go(c, offset(C, 250, 60 + i * 15)));
    go(h1, where.get(rs[0])!);
    await rs[0].until((v) => !!v.game!.contact, 'contact');
    go(h1, offset(C, 300, 270));
    await rs[0].until((v) => !v.game!.contact && v.game!.me.shieldUntil > v.now, 'abri');

    // Poursuite et captures
    for (const [i, r] of rs.entries()) {
      const h = i % 2 ? h2 : h1;
      let p = where.get(h)!;
      for (let k = 0; k < 5; k++) { p = moveToward(p, where.get(r)!, 200); go(h, p); await sleep(20); }
      await r.until((v) => !!v.game!.contact, `contact ${i}`);
      r.send({ t: 'capture' });
      if (i === 0) {
        await r.until((v) => !!v.game!.me.convertAt, 'bascule');
        await r.until((v) => v.game!.me.team === 'hunter' && !v.game!.me.convertAt, 'converti');
      }
    }
    const end = await h1.until((v) => v.phase === 'ended', 'fin');
    assert.equal(end.result!.winner, 'hunter');

    // Vocal de fin commun
    rs[3].send({ t: 'talk', on: true });
    await h1.next('speaker');
    h1.voice.length = 0;
    rs[3].ws.send(frame);
    await sleep(100);
    assert.equal(h1.voice.length, 1);

    rs[2].send({ t: 'replay', id: end.result!.id });
    const { replay } = await rs[2].next('replay');
    assert.equal(replay.players.length, 8);
    assert.ok(replay.players.every((p) => p.track.length > 0));
    const outsider = await new TestClient(srv.url, 'Intrus').connect();
    assert.match(await outsider.error({ t: 'replay', id: end.result!.id }), /disponible/);
    assert.match(await outsider.error({ t: 'join', code: end.code }), /commencé/);

    rs[2].send({ t: 'history' });
    const { entries } = await rs[2].next('history');
    assert.equal(entries[0].won, true);
    assert.equal(entries[0].initialTeam, 'runner');

    rs[1].send({ t: 'rematch' });
    await h1.until((v) => v.phase === 'lobby' && v.players.length === 8, 'revanche');
    const er = rs[2].next('erased');
    rs[2].send({ t: 'erase' });
    await er;
    await h1.until((v) => v.players.length === 7);
    h1.send({ t: 'replay', id: end.result!.id });
    assert.ok((await h1.next('replay')).replay.players.some((p) => p.name === 'Joueur effacé' && !p.track.length));
    assert.match(await h1.error({ t: 'dev', action: 'speed', value: 10 }), /inconnue/);
  } finally { await srv.close(); }
});

test('une partie en cours survit au redémarrage du serveur', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'traque-'));
  let srv = await startServer({ port: 0, config, places, dataDir });
  const cs = await setupGame(srv.url, 2, 1, C);
  cs[1].send({ t: 'pos', ...offset(C, 200, 0) });
  await cs[1].until((v) => !!v.game!.me.pos);
  await srv.close();
  srv = await startServer({ port: 0, config, places, dataDir });
  const c = new TestClient(srv.url, 'Joueur1');
  c.token = cs[1].token;
  await c.connect();
  const v = await c.until((x) => x.phase === 'playing');
  assert.ok(v.game!.me.pos);
  await srv.close();
});
