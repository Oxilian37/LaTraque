import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { defaultConfig } from '../../shared/config';
import { offset } from '../../shared/geo';
import { VOICE_FRAME } from '../../shared/protocol';
import { startServer } from '../src/server';
import { setupGame, sleep } from './helpers';

const C = { lat: 48.85, lng: 2.35 };
const N = Number(process.env.LOAD_PLAYERS ?? 20);
const SECONDS = Number(process.env.LOAD_SECONDS ?? 15);

test(`charge : ${N} joueurs en temps réel avec talkie`, async () => {
  const srv = await startServer({ port: 0, config: defaultConfig, places: async () => [], dev: true });
  const cs = await setupGame(srv.url, N, Math.max(1, Math.round(N / 5)), C);
  const room = [...srv.rooms.values()][0];
  room.s.now = room.s.match!.huntAt;
  const delay = monitorEventLoopDelay({ resolution: 10 });
  delay.enable();
  const lat: number[] = [];
  let states = 0;
  let leaks = 0;
  for (const c of cs) {
    c.bytes = 0;
    c.onState = (v) => {
      states++;
      const g = v.game!;
      leaks += g.markers.filter((m) => m.team !== g.me.team).length;
    };
  }
  const cpu = process.cpuUsage();
  const t0 = Date.now();
  let i = 0;
  // Une position par seconde et par joueur : deux fois le rythme réel de l'application.
  const move = setInterval(() => {
    i++;
    cs.forEach((c, k) => c.send({ t: 'pos', ...offset(C, 150 + (k % 5) * 50, k * (360 / N) + i) }));
  }, 1000);
  const ping = setInterval(() => {
    for (const c of cs) { const s = performance.now(); c.next('pong').then(() => lat.push(performance.now() - s)); c.send({ t: 'ping' }); }
  }, 500);
  const frame = Buffer.concat([Buffer.from([VOICE_FRAME]), Buffer.alloc(1200, 0x33)]);
  cs[N - 1].send({ t: 'talk', on: true });
  await cs[N - 1].next('speaker');
  const voice = setInterval(() => cs[N - 1].ws.send(frame), 100);
  await sleep(SECONDS * 1000);
  clearInterval(move); clearInterval(ping); clearInterval(voice);
  delay.disable();
  const used = process.cpuUsage(cpu);
  const el = (Date.now() - t0) / 1000;
  lat.sort((a, b) => a - b);
  const p95 = lat[Math.floor(lat.length * 0.95)];
  const kbps = cs.reduce((a, c) => a + c.bytes, 0) / N / el / 1024;
  console.log(`Charge ${N} joueurs : ${states} états, latence p95 ${p95.toFixed(1)} ms, boucle p99 ${(delay.percentile(99) / 1e6).toFixed(1)} ms, CPU ${(((used.user + used.system) / 1e6 / el) * 100).toFixed(1)} % (clients inclus), ${kbps.toFixed(1)} Ko/s par joueur, mémoire ${(process.memoryUsage().rss / 1e6).toFixed(0)} Mo`);
  await srv.close();
  assert.equal(leaks, 0);
  assert.ok(states >= N * (SECONDS - 3));
  assert.ok(p95 < 250);
  assert.ok(cs[N - 2].voice.length > SECONDS * 5);
  assert.equal(cs[0].voice.length, 0);
});
