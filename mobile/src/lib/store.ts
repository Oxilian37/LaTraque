import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { defaultConfig, type GameConfig } from '@shared/config';
import { moveToward, type LatLng } from '@shared/geo';
import { VOICE_FRAME, type ClientMsg, type GameEvent, type HistoryEntry, type Replay, type RoomView, type ServerMsg } from '@shared/protocol';
import { VoiceEncoder, decodeMulaw } from '@shared/voice';
import { audio } from './audio';
import { clearAlerts, fireAlert, setupAlerts } from './alerts';
import { DEFAULT_SERVER, SIM_ALLOWED } from './env';
import * as loc from './location';

export interface Profile {
  token: string;
  name: string;
  server: string;
  onboarded: boolean;
  tutorialSeen: boolean;
  mic: boolean;
  muted: boolean;
  sim: boolean;
  lockTalk: boolean;
}
export interface Toast extends GameEvent { id: number; error?: boolean }

export interface AppState_ {
  loaded: boolean;
  profile: Profile;
  status: 'offline' | 'connecting' | 'online';
  config: GameConfig;
  dev: boolean;
  view: RoomView | null;
  toasts: Toast[];
  speaker: { id: string; name: string } | null;
  talking: boolean;
  history: HistoryEntry[] | null;
  replay: Replay | null;
  answer: Extract<ServerMsg, { t: 'answer' }> | null;
  hasLocation: boolean;
  simPos: LatLng | null;
}

const KEY = 'la-traque.profile';
const newToken = () => Array.from(Crypto.getRandomBytes(24), (b) => b.toString(16).padStart(2, '0')).join('');
const blank = (): Profile => ({
  token: newToken(), name: '', server: DEFAULT_SERVER, onboarded: false, tutorialSeen: false, mic: false, muted: false,
  sim: SIM_ALLOWED && Platform.OS === 'web', lockTalk: false,
});

let state: AppState_ = {
  loaded: false, profile: { ...blank(), token: '' }, status: 'offline', config: defaultConfig, dev: false, view: null, toasts: [],
  speaker: null, talking: false, history: null, replay: null, answer: null, hasLocation: false, simPos: null,
};
const listeners = new Set<() => void>();
function set(p: Partial<AppState_>) { state = { ...state, ...p }; listeners.forEach((l) => l()); }
export const getState = () => state;
export function useApp() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state, () => state);
}

export function saveProfile(p: Partial<Profile>) {
  set({ profile: { ...state.profile, ...p } });
  AsyncStorage.setItem(KEY, JSON.stringify(state.profile)).catch(() => {});
}

// ---------- Horloge du serveur ----------
let clock = { server: 0, local: 0, speed: 1 };
export const serverNow = () => clock.server + (Date.now() - clock.local) * clock.speed;

// ---------- Notifications à l'écran ----------
let toastId = 0;
export function toast(text: string, kind: GameEvent['kind'] = 'info', error = false) {
  const t: Toast = { id: ++toastId, kind, text, error };
  set({ toasts: [...state.toasts.filter((x) => x.text !== text).slice(-1), t] });
  setTimeout(() => set({ toasts: state.toasts.filter((x) => x.id !== t.id) }), error ? 4000 : 3500);
}

// ---------- Connexion ----------
let ws: WebSocket | null = null;
let retry = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let lastRx = 0;
let synced = false;
let booting: Promise<void> | null = null;

export function boot() {
  booting ??= (async () => {
    let profile = blank();
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) profile = { ...profile, ...JSON.parse(raw) };
    } catch {}
    if (!SIM_ALLOWED) profile.sim = false;
    set({ profile, loaded: true });
    setupAlerts();
    await refreshPermissions();
    if (profile.name) connect();
    else loc.stopTracking();
  })();
  return booting;
}

export async function refreshPermissions() {
  const [l, m] = await Promise.all([loc.hasLocation(), audio.hasMic()]);
  set({ hasLocation: l });
  if (state.profile.mic && !m) saveProfile({ mic: false });
}

export function connect() {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  if (ws || !state.profile.name) return;
  set({ status: 'connecting' });
  let sock: WebSocket;
  try { sock = new WebSocket(state.profile.server); } catch { set({ status: 'offline' }); scheduleRetry(); return; }
  ws = sock;
  sock.binaryType = 'arraybuffer';
  const timeout = setTimeout(() => { if (sock.readyState !== 1) drop(sock); }, 8000);
  sock.onopen = () => {
    clearTimeout(timeout);
    lastRx = Date.now();
    sock.send(JSON.stringify({ t: 'hello', token: state.profile.token, name: state.profile.name }));
  };
  sock.onmessage = (e) => {
    if (ws !== sock) return;
    lastRx = Date.now();
    if (typeof e.data === 'string') onMessage(JSON.parse(e.data));
    else {
      const b = new Uint8Array(e.data as ArrayBuffer);
      if (b[0] === VOICE_FRAME) audio.play(decodeMulaw(b.subarray(3)), state.config.voice.sampleRate);
    }
  };
  sock.onerror = () => {};
  sock.onclose = (e) => { clearTimeout(timeout); if (ws === sock) drop(sock, e.code === 4000); };
}

function drop(sock: WebSocket, replaced = false) {
  if (ws !== sock) return;
  ws = null;
  sock.onclose = null;
  try { sock.close(); } catch {}
  stopTalking();
  set({ status: 'offline', speaker: null });
  if (replaced) toast('Ce profil est ouvert dans une autre fenêtre.', 'info', true);
  else scheduleRetry();
}
function scheduleRetry() {
  const d = Math.min(state.config.client.reconnectMaxMs, 500 * 2 ** retry++);
  retryTimer = setTimeout(connect, d);
}
export function reconnect() {
  if (ws) { const s = ws; ws = null; s.onclose = null; try { s.close(); } catch {} }
  retry = 0;
  connect();
}

setInterval(() => {
  if (!ws || ws.readyState !== 1) return;
  if (Date.now() - lastRx > 25000) drop(ws);
  else ws.send('{"t":"ping"}');
}, 10000);

AppState.addEventListener('change', (s) => {
  if (s !== 'active') return;
  if (state.loaded) refreshPermissions();
  clearAlerts();
  if (!ws && state.profile.name) reconnect();
});

export function send(m: ClientMsg) {
  if (ws && ws.readyState === 1 && state.status === 'online') { ws.send(JSON.stringify(m)); return true; }
  if (m.t !== 'pos') toast('Connexion au serveur perdue…', 'info', true);
  return false;
}

function onMessage(m: ServerMsg) {
  switch (m.t) {
    case 'welcome': retry = 0; synced = false; set({ status: 'online', config: m.config, dev: m.dev }); break;
    case 'state': synced = true; applyView(m.view); if (lastPos && m.view.game && !m.view.game.me.pos) send({ t: 'pos', ...lastPos }); break;
    case 'left':
      synced = true;
      applyView(null);
      loc.stopTracking();
      if (m.reason) toast(m.reason, 'info', true);
      break;
    case 'error': toast(m.message, 'info', true); break;
    case 'event':
      fireAlert(m.event, state.profile.muted);
      if (!['contact', 'end', 'approach', 'heat'].includes(m.event.kind)) toast(m.event.text, m.event.kind);
      break;
    case 'answer':
      set({ answer: m });
      if (!state.profile.muted) audio.tone(m.correct ? [[660, 0.1], [880, 0.1], [1100, 0.2]] : [[220, 0.25]]);
      break;
    case 'speaker':
      set({ speaker: m.id ? { id: m.id, name: m.name ?? '' } : null });
      if (state.talking && m.id !== state.view?.you) stopTalking(false);
      break;
    case 'history': set({ history: m.entries }); break;
    case 'replay': set({ replay: m.replay }); break;
    case 'erased': finishErase(); break;
  }
}

function applyView(view: RoomView | null) {
  const prev = state.view;
  if (view) clock = { server: view.now, local: Date.now(), speed: view.speed };
  const channelChanged = prev?.phase !== view?.phase || prev?.game?.me.team !== view?.game?.me.team;
  set(channelChanged ? { view, speaker: null } : { view });
  if (channelChanged && state.talking) stopTalking();
  if (!prev && view) audio.open(state.profile.mic);
  if (prev && !view) { audio.close(); set({ answer: null }); }

  const was = prev?.phase === 'playing';
  const is = view?.phase === 'playing';
  if (!was && is) {
    lastSent = 0;
    if (prev) lastPos = null;
    set({ answer: null });
    if (state.profile.sim) startSim(view!.game!.me.pos ?? view!.center!);
    else loc.startTracking(state.config.client.gpsEveryMs, state.config.client.gpsMinDistance);
    if (state.profile.lockTalk && state.profile.mic) setTimeout(() => enableLockTalk(true), 500);
  }
  if (was && !is) {
    stopSim();
    loc.stopTracking();
    audio.setLockScreenTalk(false);
    set({ toasts: [] });
  }
}

// ---------- GPS ----------
let lastSent = 0;
let lastPos: LatLng | null = null;

async function onPosition(p: LatLng) {
  if (!state.loaded) await boot();
  if (!ws && state.profile.name) { retry = 0; if (retryTimer) clearTimeout(retryTimer); connect(); }
  if (state.status === 'online' && synced && state.view?.phase !== 'playing') { loc.stopTracking(); return; }
  lastPos = p;
  const now = Date.now();
  if (now - lastSent < state.config.client.gpsEveryMs * 0.75) return;
  if (send({ t: 'pos', lat: p.lat, lng: p.lng })) lastSent = now;
}
loc.setLocationSink(onPosition);
// Renvoie la dernière position si le joueur ne bouge pas ou après une coupure.
setInterval(() => {
  if (lastPos && state.view?.phase === 'playing' && Date.now() - lastSent > 5000 && send({ t: 'pos', ...lastPos })) lastSent = Date.now();
}, 2500);

// ---------- Simulation GPS (développement) ----------
let simTimer: ReturnType<typeof setInterval> | null = null;
let simGoal: LatLng | null = null;
function startSim(p: LatLng) {
  stopSim();
  simMove(p, true);
  simTimer = setInterval(() => {
    if (!simGoal || !state.simPos) return;
    const next = moveToward(state.simPos, simGoal, state.config.client.simSpeed / 2);
    if (next.lat === simGoal.lat && next.lng === simGoal.lng) simGoal = null;
    set({ simPos: next });
    lastPos = next;
    if (Date.now() - lastSent > 900 || !simGoal) { lastSent = Date.now(); send({ t: 'pos', ...next }); }
  }, 500);
}
function stopSim() { if (simTimer) clearInterval(simTimer); simTimer = null; simGoal = null; if (state.simPos) set({ simPos: null }); }
export function simMove(p: LatLng, teleport: boolean) {
  if (!SIM_ALLOWED) return;
  if (!teleport) { simGoal = { lat: p.lat, lng: p.lng }; return; }
  simGoal = null;
  const q = { lat: p.lat, lng: p.lng };
  set({ simPos: q });
  lastPos = q;
  lastSent = Date.now();
  send({ t: 'pos', ...q });
}

// ---------- Talkie ----------
let encoder: VoiceEncoder | null = null;
export async function startTalking() {
  if (state.talking || !state.view) return;
  if (!state.profile.mic) { toast('Active le micro depuis l’accueil pour parler.'); return; }
  if (state.speaker && state.speaker.id !== state.view.you) { toast(`${state.speaker.name} parle déjà.`); return; }
  if (!send({ t: 'talk', on: true })) return;
  set({ talking: true });
  const { sampleRate, frameSamples } = state.config.voice;
  encoder = new VoiceEncoder(sampleRate, frameSamples, (f) => {
    if (!state.talking || !ws || ws.readyState !== 1) return;
    const out = new Uint8Array(f.length + 1);
    out[0] = VOICE_FRAME;
    out.set(f, 1);
    ws.send(out.buffer);
  });
  const enc = encoder;
  const ok = await audio.startMic((s, r) => enc.push(s, r));
  if (!ok) { stopTalking(); toast('Micro indisponible.', 'info', true); }
}
export function stopTalking(notify = true) {
  if (!state.talking) return;
  audio.stopMic();
  encoder = null;
  set({ talking: false });
  if (notify && ws?.readyState === 1) ws.send(JSON.stringify({ t: 'talk', on: false }));
}
export function enableLockTalk(on: boolean) {
  saveProfile({ lockTalk: on });
  if (state.view?.phase === 'playing') audio.setLockScreenTalk(on, (t) => (t ? startTalking() : stopTalking()));
}

// ---------- Profil ----------
export function setName(name: string) {
  const first = !state.profile.name;
  saveProfile({ name });
  if (first || state.status !== 'online') reconnect();
  else send({ t: 'rename', name });
}
export function setServer(server: string) {
  saveProfile({ server });
  applyView(null);
  reconnect();
}
export function clearReplay() { set({ replay: null }); }
export function clearAnswer() { set({ answer: null }); }

let eraseTimer: ReturnType<typeof setTimeout> | null = null;
export function eraseData() {
  if (!send({ t: 'erase' })) return;
  eraseTimer = setTimeout(() => toast('Le serveur ne répond pas. Réessaie.', 'info', true), 6000);
}
async function finishErase() {
  if (eraseTimer) clearTimeout(eraseTimer);
  if (ws) { const s = ws; ws = null; s.onclose = null; try { s.close(); } catch {} }
  applyView(null);
  await AsyncStorage.removeItem(KEY).catch(() => {});
  set({ profile: { ...blank(), server: state.profile.server }, status: 'offline', history: null, replay: null, toasts: [] });
  toast('Tes données ont été effacées.');
}

// Point d'accès pour les tests automatisés, uniquement en développement.
if (SIM_ALLOWED && Platform.OS === 'web') (globalThis as any).__traqueSim = { move: (lat: number, lng: number) => simMove({ lat, lng }, true), view: () => state.view };
