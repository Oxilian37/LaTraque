export interface AudioEngine {
  hasMic(): Promise<boolean>;
  requestMic(): Promise<boolean>;
  /** Ouvre la session audio pour la durée d'une partie. */
  open(withMic: boolean): Promise<void>;
  close(): Promise<void>;
  startMic(onSamples: (s: Float32Array, rate: number) => void): Promise<boolean>;
  stopMic(): void;
  /** Autorise la prise de parole depuis l'écran verrouillé. */
  setLockScreenTalk(enabled: boolean, onToggle?: (on: boolean) => void): void;
  play(samples: Float32Array<ArrayBuffer>, rate: number): void;
  tone(notes: Note[]): void;
}
/** [fréquence Hz, durée s] ; 0 Hz = silence. */
export type Note = [number, number];

export function synth(notes: Note[], rate: number): Float32Array<ArrayBuffer> {
  const total = Math.floor(notes.reduce((a, n) => a + n[1], 0) * rate) + notes.length;
  const out = new Float32Array(total);
  let i = 0;
  for (const [f, d] of notes) {
    const n = Math.floor(d * rate);
    for (let k = 0; k < n; k++, i++) {
      if (!f) continue;
      const env = Math.min(1, k / (rate * 0.01), (n - k) / (rate * 0.04));
      const ph = (2 * Math.PI * f * k) / rate;
      out[i] = (Math.sin(ph) * 0.7 + Math.sin(ph * 2) * 0.2) * env * 0.35;
    }
  }
  return out;
}

export function upsample(s: Float32Array, from: number, to: number): Float32Array<ArrayBuffer> {
  const n = Math.floor((s.length * to) / from);
  const out = new Float32Array(n);
  const r = from / to;
  for (let i = 0; i < n; i++) {
    const x = i * r;
    const j = Math.floor(x);
    const a = s[j];
    const b = s[Math.min(j + 1, s.length - 1)];
    out[i] = a + (b - a) * (x - j);
  }
  return out;
}
