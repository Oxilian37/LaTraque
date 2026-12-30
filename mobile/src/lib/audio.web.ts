import { synth, type AudioEngine, type Note } from './audioTypes';

let ctx: AudioContext | null = null;
let next = 0;
let stream: MediaStream | null = null;
let node: ScriptProcessorNode | null = null;
let granted = false;
let wanted = false;

function get() {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
function source(s: Float32Array<ArrayBuffer>, rate: number) {
  const c = get();
  const b = c.createBuffer(1, s.length, rate);
  b.copyToChannel(s, 0);
  const src = c.createBufferSource();
  src.buffer = b;
  src.connect(c.destination);
  return src;
}

export const audio: AudioEngine = {
  async hasMic() {
    try {
      const p = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      granted = p.state === 'granted';
    } catch {}
    return granted;
  },
  async requestMic() {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
      granted = true;
    } catch { granted = false; }
    return granted;
  },
  async open() { try { get(); } catch {} },
  async close() { audio.stopMic(); const c = ctx; ctx = null; next = 0; await c?.close().catch(() => {}); },
  async startMic(onSamples) {
    wanted = true;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (!wanted) { s.getTracks().forEach((t) => t.stop()); return true; }
      stream = s;
      const c = get();
      const input = c.createMediaStreamSource(s);
      node = c.createScriptProcessor(4096, 1, 1);
      node.onaudioprocess = (e) => onSamples(e.inputBuffer.getChannelData(0), c.sampleRate);
      input.connect(node);
      node.connect(c.destination);
      return true;
    } catch { return false; }
  },
  stopMic() {
    wanted = false;
    if (node) { node.onaudioprocess = null; node.disconnect(); node = null; }
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  },
  setLockScreenTalk() {},
  play(samples, rate) {
    if (!ctx) return;
    const now = ctx.currentTime;
    if (next - now > 1) return;
    if (next < now) next = now + 0.15;
    const src = source(samples, rate);
    src.start(next);
    next += samples.length / rate;
  },
  tone(notes: Note[]) {
    if (!ctx || ctx.state !== 'running') return;
    source(synth(notes, ctx.sampleRate), ctx.sampleRate).start();
  },
};
