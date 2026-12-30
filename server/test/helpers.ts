import { AGENT_IDS } from '../../shared/content';
import type { LatLng } from '../../shared/geo';
import { TestClient } from '../src/client';

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function setupGame(url: string, n: number, hunters: number, center: LatLng) {
  const cs = await Promise.all(Array.from({ length: n }, (_, i) => new TestClient(url, `Joueur${i}`).connect()));
  cs[0].send({ t: 'create' });
  const { code } = await cs[0].until((v) => v.phase === 'lobby');
  for (const c of cs.slice(1)) c.send({ t: 'join', code });
  await cs[0].until((v) => v.players.length === n);
  cs[0].send({ t: 'zone', center });
  cs.forEach((c, i) => { if (i < hunters) c.send({ t: 'volunteer', on: true }); c.send({ t: 'ready', on: true }); });
  await cs[0].until((v) => v.blockers.length === 0);
  cs[0].send({ t: 'formTeams' });
  await Promise.all(cs.map((c) => c.until((v) => v.phase === 'selection')));
  cs.forEach((c, i) => { c.send({ t: 'agent', agent: AGENT_IDS[i % 4] }); c.send({ t: 'safety', on: true }); });
  await cs[0].until((v) => v.blockers.length === 0);
  cs[0].send({ t: 'start' });
  await Promise.all(cs.map((c) => c.until((v) => v.phase === 'playing')));
  return cs;
}
