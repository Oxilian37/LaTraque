// Ajoute des joueurs simulés à un salon : npm run bots -- CODE [nombre] [url]
import { spawnBot } from '../src/bot';
const [code, n = '3', url = 'ws://127.0.0.1:8787/ws'] = process.argv.slice(2);
if (!code) { console.error('Usage : npm run bots -- CODE [nombre] [url]'); process.exit(1); }
for (let i = 0; i < Number(n); i++) await spawnBot(url, code.toUpperCase());
console.log(`${n} joueur(s) simulé(s) dans ${code}. Ctrl+C pour arrêter.`);
