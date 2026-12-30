import fs from 'node:fs';
import { defaultConfig, mergeConfig } from '../../shared/config';
import { startServer } from './server';
import { spawnBot } from './bot';

const env = process.env;
const dev = process.argv.includes('--dev') || env.DEV_MODE === '1';
const config = env.CONFIG_FILE ? mergeConfig(defaultConfig, JSON.parse(fs.readFileSync(env.CONFIG_FILE, 'utf8'))) : defaultConfig;

const srv = await startServer({
  port: Number(env.PORT ?? 8787),
  config,
  dataDir: env.DATA_DIR ?? './data',
  dev,
  devSpeed: Number(env.DEV_SPEED ?? 1),
  webDir: env.WEB_DIR,
  overpass: env.OVERPASS_URLS?.split(',').map((s) => s.trim()).filter(Boolean),
  nominatim: env.NOMINATIM_URL,
  spawnBot: dev ? (url, code) => { spawnBot(url, code).catch(console.error); } : undefined,
});
console.log(`Serveur La Traque sur le port ${srv.port}${dev ? ' (mode développement)' : ''}`);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { srv.close().then(() => process.exit(0)); });
