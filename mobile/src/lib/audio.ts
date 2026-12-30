import { Platform } from 'react-native';
import {
  AudioContext, AudioManager, AudioRecorder, PlaybackNotificationManager, RecordingNotificationManager,
  type AudioBufferQueueSourceNode, type AudioEventSubscription,
} from 'react-native-audio-api';
import { synth, upsample, type AudioEngine, type Note } from './audioTypes';

let ctx: AudioContext | null = null;
let queue: AudioBufferQueueSourceNode | null = null;
let queuedUntil = 0;
let recorder: AudioRecorder | null = null;
let sink: ((s: Float32Array, rate: number) => void) | null = null;
let keepMic = false;
let lockTalk: ((on: boolean) => void) | null = null;
let subs: AudioEventSubscription[] = [];
let micAllowed = false;
let opening: Promise<void> | null = null;

function ensureCtx() {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'balanced' });
    queue = ctx.createBufferQueueSource({ pitchCorrection: false });
    queue.connect(ctx.destination);
    queue.start();
    queuedUntil = 0;
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function buffer(c: AudioContext, s: Float32Array<ArrayBuffer>) {
  const b = c.createBuffer(1, s.length, c.sampleRate);
  b.copyToChannel(s, 0);
  return b;
}

let recOpening: Promise<boolean> | null = null;
function openRecorder(): Promise<boolean> {
  if (recorder) return Promise.resolve(true);
  recOpening ??= createRecorder().finally(() => { recOpening = null; });
  return recOpening;
}
async function createRecorder() {
  const r = new AudioRecorder({ androidInputPreset: 'voiceCommunication' });
  r.onAudioReady({ sampleRate: 48000, bufferLength: 4800, channelCount: 1 }, ({ buffer: b, numFrames }) => {
    if (sink) sink(b.getChannelData(0).subarray(0, numFrames), b.sampleRate);
  });
  const res = await r.start();
  if (res.status === 'error') { r.clearOnAudioReady(); return false; }
  recorder = r;
  return true;
}
function closeRecorder() {
  if (!recorder) return;
  const r = recorder;
  recorder = null;
  r.clearOnAudioReady();
  r.stop().catch(() => {});
}

function showLock() {
  PlaybackNotificationManager.show({
    title: 'La Traque',
    artist: lockTalk ? (sink ? 'Tu parles… appuie sur pause' : 'Appuie sur lecture pour parler') : 'Talkie et alertes actifs',
    state: lockTalk && !sink ? 'paused' : 'playing',
    isLiveStream: true,
  }).catch(() => {});
}

export const audio: AudioEngine = {
  async hasMic() {
    try { return (await AudioManager.checkRecordingPermissions()) === 'Granted'; } catch { return false; }
  },
  async requestMic() {
    try { return (await AudioManager.requestRecordingPermissions()) === 'Granted'; } catch { return false; }
  },
  open(withMic) {
    opening = (async () => {
      micAllowed = withMic;
      try {
        AudioManager.setSystemOptions({
          ios: withMic
            ? { category: 'playAndRecord', mode: 'default', options: ['defaultToSpeaker', 'allowBluetoothHFP', 'allowBluetoothA2DP'], allowHaptics: true }
            : { category: 'playback', mode: 'default', options: [], allowHaptics: true },
        });
        await AudioManager.setAudioSessionActivity(true);
        ensureCtx();
        showLock();
      } catch (e) { console.warn('audio', e); }
    })();
    return opening;
  },
  async close() {
    await opening;
    audio.setLockScreenTalk(false);
    sink = null;
    closeRecorder();
    PlaybackNotificationManager.hide().catch(() => {});
    const c = ctx;
    ctx = null; queue = null;
    try { await c?.close(); await AudioManager.setAudioSessionActivity(false); } catch {}
  },
  async startMic(onSamples) {
    await opening;
    sink = onSamples;
    const ok = await openRecorder().catch(() => false);
    if (!ok) sink = null;
    else if (!sink && !keepMic) closeRecorder();
    if (lockTalk) showLock();
    return ok;
  },
  stopMic() {
    sink = null;
    if (!keepMic) closeRecorder();
    if (lockTalk) showLock();
  },
  setLockScreenTalk(enabled, onToggle) {
    subs.forEach((s) => s.remove());
    subs = [];
    const on = enabled && micAllowed && !!onToggle;
    lockTalk = on ? onToggle! : null;
    keepMic = on;
    if (on) {
      // Le micro reste ouvert pour pouvoir parler écran verrouillé ; rien n'est envoyé hors prise de parole.
      openRecorder().then(() => { if (!keepMic && !sink) closeRecorder(); }).catch(() => {});
      if (Platform.OS === 'android') RecordingNotificationManager.show({ title: 'La Traque', contentText: 'Micro prêt pour le talkie' }).catch(() => {});
      subs.push(PlaybackNotificationManager.addEventListener('playbackNotificationPlay', () => lockTalk?.(true)));
      subs.push(PlaybackNotificationManager.addEventListener('playbackNotificationPause', () => lockTalk?.(false)));
    } else {
      if (Platform.OS === 'android') RecordingNotificationManager.hide().catch(() => {});
      if (!sink) closeRecorder();
    }
    PlaybackNotificationManager.enableControl('play', on).catch(() => {});
    PlaybackNotificationManager.enableControl('pause', on).catch(() => {});
    if (ctx) showLock();
  },
  play(samples, rate) {
    if (!ctx || !queue) return;
    const now = ctx.currentTime;
    if (queuedUntil - now > 1) return; // trop de retard : on saute
    if (queuedUntil < now) {
      queue.enqueueBuffer(buffer(ctx, new Float32Array(Math.floor(ctx.sampleRate * 0.15))));
      queuedUntil = now + 0.15;
    }
    const up = upsample(samples, rate, ctx.sampleRate);
    queue.enqueueBuffer(buffer(ctx, up));
    queuedUntil += up.length / ctx.sampleRate;
  },
  tone(notes: Note[]) {
    if (!ctx) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer(ctx, synth(notes, ctx.sampleRate));
      src.connect(ctx.destination);
      src.start();
    } catch {}
  },
};
