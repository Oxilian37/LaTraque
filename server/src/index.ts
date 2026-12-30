import fs from 'node:fs';
import { defaultConfig, mergeConfig } from '../../shared/config';
import { startServer } from './server';
import { spawnBot } from './bot';

const env = process.env;
// Coolify et Docker Compose transmettent souvent les variables non renseignées sous forme vide.
const get = (k: string) => env[k]?.trim() || undefined;
const parse = (name: string, text: string) => {
  try { return JSON.parse(text); } catch (e) { console.error(`${name} : JSON invalide (${(e as Error).message})`); process.exit(1); }
};

const dev = process.argv.includes('--dev') || get('DEV_MODE') === '1';
let config = defaultConfig;
const configFile = get('CONFIG_FILE');
const configJson = get('CONFIG_JSON');
if (configFile) config = mergeConfig(config, parse('CONFIG_FILE', fs.readFileSync(configFile, 'utf8')));
if (configJson) config = mergeConfig(config, parse('CONFIG_JSON', configJson));

const overpass = get('OVERPASS_URLS')?.split(',').map((s) => s.trim()).filter(Boolean);
const nominatim = get('NOMINATIM_URL');

const srv = await startServer({
  port: Number(get('PORT') ?? 8787),
  config,
  dataDir: get('DATA_DIR') ?? './data',
  dev,
  devSpeed: Number(get('DEV_SPEED') ?? 1),
  webDir: get('WEB_DIR'),
  overpass: overpass?.length ? overpass : undefined,
  nominatim: nominatim?.toLowerCase() === 'off' ? '' : nominatim,
  spawnBot: dev ? (url, code) => { spawnBot(url, code).catch(console.error); } : undefined,
});
console.log(`Serveur La Traque sur le port ${srv.port}${dev ? ' (mode développement)' : ''}`);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { srv.close().then(() => process.exit(0)); });
