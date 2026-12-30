// Parcours de bout en bout dans un navigateur.
// Prérequis : serveur en mode développement (npm run server) et Expo web (npm run web).
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const URL = process.env.WEB_URL ?? 'http://localhost:8081';
const OUT = process.env.OUT ?? 'out';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? undefined,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});
const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (m) => console.log('•', m);

async function player(name, mic = true) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'fr-FR', permissions: mic ? ['microphone'] : [] });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.frames_in = 0;
  page.on('websocket', (ws) => ws.on('framereceived', (f) => { if (typeof f.payload !== 'string') page.frames_in++; }));
  page.btn = (n) => page.getByRole('button', { name: n, exact: true });
  page.view = () => page.evaluate(() => globalThis.__traqueSim.view());
  page.move = (p) => page.evaluate(([a, b]) => globalThis.__traqueSim.move(a, b), [p.lat, p.lng]);
  page.until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 30000 });
  page.shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
  await page.goto(URL);
  await page.getByLabel('Pseudo').fill(name);
  return page;
}
const off = (p, m, b) => ({ lat: p.lat + (m * Math.cos((b * Math.PI) / 180)) / 111320, lng: p.lng + (m * Math.sin((b * Math.PI) / 180)) / (111320 * Math.cos((p.lat * Math.PI) / 180)) });

let pages = [];
try {
  const A = await player('Alex');
  const B = await player('Sam', false);
  pages = [A, B];
  await A.shot('01-pseudo');
  for (const p of pages) {
    await p.btn('C’est parti').click();
    await p.getByText('Avant de sortir').waitFor();
  }
  await A.getByTestId('perm-mic').click();
  await A.getByText('Autorisé').waitFor();
  await A.shot('02-permissions');
  await A.btn('Continuer').click();
  await A.btn('Suivant').click();
  await A.shot('03-tutoriel');
  await A.btn('Passer').click();
  await B.btn('Continuer').click();
  await B.btn('Passer').click();
  log('accueil et tutoriel');

  await A.btn('Règles').click();
  await A.getByText('Jeu conseillé à partir de 15 ans.').waitFor();
  await A.btn('Retour').click();
  await A.btn('Historique').click();
  await A.getByText('Aucune partie pour l’instant.').waitFor();
  await A.btn('Retour').click();
  await A.getByLabel('Code de la partie').fill('ZZZZZ');
  await A.btn('Rejoindre').click();
  await A.getByText('Aucune partie avec ce code.').waitFor();
  await A.getByLabel('Code de la partie').fill('');
  await A.shot('04-accueil');

  await A.btn('Créer une partie').click();
  const code = await A.getByTestId('room-code').innerText();
  await A.getByText('Il faut au moins 2 joueurs.').waitFor();
  await B.getByLabel('Code de la partie').fill(code);
  await B.btn('Rejoindre').click();
  await A.getByText('Sam', { exact: true }).waitFor();
  log('salon ' + code);

  // Vocal du salon
  const talk = await A.btn('Maintiens pour parler').boundingBox();
  await A.mouse.move(talk.x + 50, talk.y + 20);
  await A.mouse.down();
  await B.getByText('Alex parle').waitFor();
  await sleep(1500);
  await A.mouse.up();
  assert.ok(B.frames_in > 3, 'trames vocales reçues');
  await B.getByText('Activer le micro pour parler').waitFor();
  log(`vocal : ${B.frames_in} trames`);

  await A.btn('Préparer').click();
  await A.getByTestId('map').waitFor();
  await A.btn('Diminuer : Balayage').click();
  await A.btn('Augmenter : Balayage').click();
  await sleep(2500);
  await A.shot('05-reglages');
  await A.btn('Valider la zone').click();
  await A.btn('Ajouter 3 joueurs simulés').click();
  await A.getByText('Joueurs (5)').waitFor();
  await A.getByRole('button', { name: /^Exclure/ }).last().click();
  await A.btn('Exclure').click();
  await A.getByText('Joueurs (4)').waitFor();
  await B.getByRole('switch', { name: 'Volontaire pour être Veilleur' }).click();
  await A.btn('Je suis prêt').click();
  await B.btn('Je suis prêt').click();
  await A.getByText('4/4 prêts').waitFor();
  await A.mouse.move(200, 400); await A.mouse.wheel(0, -2000);
  await sleep(4000);
  await A.shot('salon');
  await A.btn('Former les camps').click();

  await B.getByText('Capture toutes les Lucioles avant la fin du chrono.').waitFor();
  await A.getByRole('radio', { name: 'Écho' }).click();
  await sleep(400);
  await A.shot('06-agents');
  await B.getByRole('radio', { name: 'Silex' }).click();
  for (const p of pages) {
    await p.btn('Continuer').click();
    if (p === A) await p.shot('07-securite');
    await p.btn('J’accepte ces consignes').click();
  }
  await A.getByText('Les camps').waitFor();
  await sleep(500);
  await A.shot('08-camps');
  await A.btn('Lancer la partie').click();
  log('partie lancée');

  await A.until(() => globalThis.__traqueSim.view()?.game?.me.pos);
  const c = (await A.view()).center;
  await B.move(off(c, 150, 200));
  await A.move(off(c, 200, 20));
  // Un appui sur la carte déplace le joueur simulé
  const before = (await A.view()).game.me.pos;
  await sleep(500);
  await A.mouse.click(250, 480);
  await A.until((b) => Math.abs(globalThis.__traqueSim.view().game.me.pos.lat - b) > 1e-5, before.lat);
  await A.btn('Simulation').click();
  await A.btn('×20').click();
  await A.until(() => globalThis.__traqueSim.view().game.hunting);
  await A.btn('×1').click();
  await A.btn('Fermer le panneau').click();

  // Énigme
  await A.btn('Balises').click();
  await sleep(300);
  await A.shot('09-balises');
  const ms = (await A.view()).game.missions;
  const far = ms.reduce((a, b) => (Math.hypot(b.lat - off(c, 150, 200).lat, b.lng - off(c, 150, 200).lng) > Math.hypot(a.lat - off(c, 150, 200).lat, a.lng - off(c, 150, 200).lng) ? b : a));
  await A.getByRole('button', { name: far.place, exact: true }).first().click();
  await A.btn('M’y téléporter (simulation)').click();
  await A.until(() => globalThis.__traqueSim.view().game.missions.some((m) => m.riddle));
  const riddle = (await A.view()).game.missions.find((m) => m.riddle).riddle;
  await A.shot('10-enigme');
  for (const ch of riddle.choices) {
    await A.btn(ch).click();
    await sleep(700);
    if (await A.getByText('Bien joué !').isVisible()) break;
    await A.getByText('À toi de réessayer.').waitFor();
  }
  await A.getByText('Bien joué !').waitFor();
  await A.btn('Reprendre la partie').click();
  log('énigme résolue : ' + far.place);

  // Pouvoir
  await A.btn('Ouïe fine').click();
  await A.btn('Activer').click();
  await A.getByText(/Ouïe fine \d/).waitFor();

  // Carte côté Veilleur et côté Luciole
  await B.btn('Simulation').click();
  await B.btn('×5').click();
  await sleep(3000);
  await B.btn('×1').click();
  await B.btn('Fermer le panneau').click();
  await B.move(off(c, 80, 230));
  await A.move(off(off(c, 80, 230), 120, 50));
  await A.getByText(/Un Veilleur arrive/).waitFor();
  await sleep(5000);
  await A.shot('11-carte-luciole');
  await B.shot('carte');

  // Rechargement de la page : reprise de la partie
  await A.reload();
  await A.until(() => globalThis.__traqueSim?.view()?.phase === 'playing');
  log('reprise après rechargement');

  // Contact
  const hv = (await B.view()).game.me.pos;
  await A.move(off(hv, 25, 50));
  await A.getByText('Ne cours plus !').waitFor();
  await B.getByText('Trouve Alex !').waitFor();
  assert.equal((await B.view()).game.markers.filter((m) => m.enemy && m.name === 'Alex').length, 0);
  await sleep(600);
  await A.shot('contact');
  await B.shot('12-contact-veilleur');
  await A.btn('On m’a trouvé').click();
  await A.btn('Confirmer la capture').click();
  await A.getByText('Tu changes de camp').waitFor();
  await A.shot('13-bascule');
  log('capture');

  // Fin par le chrono, accéléré
  await B.btn('Simulation').click();
  await B.btn('×60').click();
  await B.btn('Fermer le panneau').click();
  await A.until(() => globalThis.__traqueSim.view().game?.nextZone || globalThis.__traqueSim.view().phase === 'ended');
  await A.shot('14-zone');
  await A.waitForFunction(() => globalThis.__traqueSim.view().phase === 'ended', null, { timeout: 60000 });
  await A.btn('Revanche').waitFor();
  await A.shot('15-fin');
  await A.btn('Revoir les trajets').click();
  await A.btn('Pause').waitFor();
  await A.btn('Pause').click();
  const bar = await A.getByLabel('Avancer dans le rejeu').boundingBox();
  await A.mouse.click(bar.x + bar.width * 0.6, bar.y + 10);
  await sleep(1500);
  assert.ok(!(await A.getByText(/NaN/).count()));
  await A.shot('16-rejeu');
  await A.btn('Événements').click();
  await A.getByText('Départ de la partie').last().waitFor();
  await A.btn('Retour').click();
  await B.btn('Revanche').click();
  await A.getByTestId('room-code').waitFor();
  log('fin, rejeu, revanche');

  await A.btn('Quitter le salon').click();
  await A.btn('Quitter').click();
  await B.btn('Former les camps').waitFor();
  await A.btn('Historique').click();
  await A.btn('Revoir la partie').first().waitFor();
  await A.shot('17-historique');
  await A.btn('Retour').click();
  await A.btn('Effacer mes données').click();
  await A.btn('Tout effacer').click();
  await A.getByText('Tes données ont été effacées.').waitFor();
  await B.btn('Quitter le salon').click();
  await B.btn('Quitter').click();
  await B.btn('Créer une partie').waitFor();
  assert.deepEqual(errors, []);
  log('Parcours complet réussi');
} catch (e) {
  for (const [i, p] of pages.entries()) await p.shot(`erreur-${i}`).catch(() => {});
  console.error(errors);
  throw e;
} finally {
  await browser.close();
}
