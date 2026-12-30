// Vérifie que chaque champ de saisie reste visible au-dessus d'un clavier simulé.
// Ce test ne couvre que le navigateur : le comportement natif se vérifie sur téléphone.
// Prérequis : Expo web (npm run web). Le serveur est facultatif.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const URL = process.env.WEB_URL ?? 'http://localhost:8081';
const OUT = process.env.OUT ?? 'out';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? undefined });
const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Le clavier d'un navigateur mobile réduit la zone visible (visualViewport) sans réduire la page.
function fakeViewport() {
  const vv = new EventTarget();
  let kb = 0;
  Object.defineProperties(vv, {
    width: { get: () => innerWidth }, height: { get: () => innerHeight - kb },
    offsetTop: { value: 0 }, offsetLeft: { value: 0 }, pageTop: { value: 0 }, pageLeft: { value: 0 }, scale: { value: 1 },
  });
  Object.defineProperty(window, 'visualViewport', { get: () => vv, configurable: true });
  window.__keyboard = (h) => {
    kb = h;
    let el = document.getElementById('fake-keyboard');
    if (!el) {
      el = document.createElement('div');
      el.id = 'fake-keyboard';
      el.textContent = 'Clavier simulé';
      el.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#3a3d46;color:#cfd3dc;display:flex;align-items:center;justify-content:center;font:16px sans-serif';
      document.body.append(el);
    }
    el.style.height = `${h}px`;
    el.style.display = h ? 'flex' : 'none';
    vv.dispatchEvent(new Event('resize'));
  };
}

// Position du champ et de la zone défilante qui le contient.
const geometry = (loc) => loc.evaluate((el) => {
  let p = el.parentElement;
  while (p && !['auto', 'scroll'].includes(getComputedStyle(p).overflowY)) p = p.parentElement;
  const r = el.getBoundingClientRect(), v = p.getBoundingClientRect();
  return { top: r.top, bottom: r.bottom, viewTop: v.top, viewBottom: v.bottom, focused: document.activeElement === el };
});

async function visible(loc, limit, what) {
  let g;
  for (let i = 0; i < 20; i++) {
    await sleep(100);
    g = await geometry(loc);
    if (i >= 5 && g.top >= g.viewTop - 1 && g.bottom <= Math.min(g.viewBottom, limit) + 1) return g;
  }
  assert.fail(`${what} masqué : ${JSON.stringify({ ...g, limit })}`);
}

try {
  for (const [width, height, kb] of [[390, 844, 336], [375, 667, 300], [360, 640, 320]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, locale: 'fr-FR' });
    await ctx.addInitScript(fakeViewport);
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    page.on('pageerror', (e) => errors.push(e.message));
    const btn = (n) => page.getByRole('button', { name: n, exact: true });
    const limit = height - kb;
    const keyboard = async (h) => { await page.evaluate((x) => window.__keyboard(x), h); await sleep(150); };
    const shot = (n) => page.screenshot({ path: `${OUT}/clavier-${width}-${n}.png` });
    const type = async (label, text, name, action) => {
      const f = page.getByLabel(label, { exact: true });
      await f.click();
      await keyboard(kb);
      await f.fill('');
      await f.pressSequentially(text);
      assert.equal(await f.inputValue(), text);
      const g = await visible(f, limit, label);
      assert.ok(g.focused, `${label} garde le focus`);
      if (action) {
        const b = await btn(action).boundingBox();
        assert.ok(b.y + b.height <= limit + 1, `${action} au-dessus du clavier`);
      }
      await shot(name);
      return f;
    };

    await page.goto(URL);
    await type('Pseudo', 'Alex', 'pseudo', 'C’est parti');
    await btn('C’est parti').click();
    await keyboard(0);
    await btn('Continuer').click();
    await btn('Passer').click();

    await page.getByLabel('Code de la partie').waitFor();
    await sleep(500);
    await type('Code de la partie', 'ABCDE', 'code', 'Rejoindre');
    // Le clavier grandit (bandeau de suggestions, émojis).
    await keyboard(kb + 60);
    await visible(page.getByLabel('Code de la partie'), limit - 60, 'Code après agrandissement');
    await keyboard(0);
    await page.getByLabel('Code de la partie').fill('');

    await btn('Réglages').click();
    const name = page.getByLabel('Pseudo', { exact: true });
    await name.waitFor();
    await sleep(300);
    assert.equal(await page.getByText(/adresse du serveur/i).count(), 0, 'adresse du serveur absente des réglages');
    assert.equal(await page.getByLabel(/serveur/i).count(), 0);
    assert.equal(await page.locator('input').count(), 2, 'seuls le code et le pseudo se saisissent');
    const closed = await geometry(name);
    await type('Pseudo', 'Camille', 'pseudo-reglages', limit >= 360 ? 'Enregistrer' : undefined);

    await keyboard(0);
    await sleep(500);
    const after = await geometry(name);
    assert.ok(Math.abs(after.viewBottom - closed.viewBottom) <= 1, 'le panneau reprend sa place');

    await keyboard(kb);
    await visible(name, limit, 'Pseudo des réglages à la réouverture');
    await btn('Enregistrer').click();
    await keyboard(0);
    await page.getByText('Camille', { exact: true }).waitFor();

    // Cas où le système réduit lui-même la fenêtre, comme le fait le code natif Android.
    await page.getByLabel('Code de la partie').click();
    await page.setViewportSize({ width, height: limit });
    await visible(page.getByLabel('Code de la partie'), limit, 'Code, fenêtre réduite');
    await page.setViewportSize({ width, height });
    await btn('Réglages').click();
    await name.click();
    await page.setViewportSize({ width, height: limit });
    await visible(name, limit, 'Pseudo des réglages, fenêtre réduite');
    await page.setViewportSize({ width, height });
    await btn('Fermer le panneau').click();

    console.log(`• clavier ${width}×${height}`);
    await ctx.close();
  }
  // En développement, une adresse déjà enregistrée est conservée, sauf si EXPO_PUBLIC_SERVER_URL est fournie.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR' });
  const saved = 'ws://127.0.0.1:9/ws';
  const expected = process.env.EXPO_PUBLIC_SERVER_URL || saved;
  await ctx.addInitScript((server) => {
    if (!localStorage.getItem('la-traque.profile')) localStorage.setItem('la-traque.profile', JSON.stringify({ token: 'a'.repeat(48), name: 'Alex', server, onboarded: true, tutorialSeen: true }));
  }, saved);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  const socket = page.waitForEvent('websocket', { predicate: (ws) => ws.url().endsWith('/ws'), timeout: 20000 });
  await page.goto(URL);
  assert.equal((await socket).url(), expected);
  await page.getByText('Alex', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Réglages', exact: true }).click();
  await page.getByLabel('Pseudo', { exact: true }).fill('Camille');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.getByText('Camille', { exact: true }).waitFor();
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('la-traque.profile')));
  assert.equal(kept.server, expected);
  assert.equal(kept.token, 'a'.repeat(48));
  assert.equal(kept.name, 'Camille');
  await ctx.close();
  console.log(`• adresse du serveur : ${expected}`);

  assert.deepEqual(errors, []);
  console.log('• Tous les champs restent visibles');
} finally {
  await browser.close();
}
