/** Codec G.711 µ-law : un octet par échantillon. */
export function encodeMulaw(sample: number): number {
  let s = Math.max(-1, Math.min(1, sample)) * 32635;
  const sign = s < 0 ? 0x80 : 0;
  if (sign) s = -s;
  s = Math.round(s) + 0x84;
  let exp = 7;
  for (let mask = 0x4000; (s & mask) === 0 && exp > 0; mask >>= 1) exp--;
  const mant = (s >> (exp + 3)) & 0x0f;
  return ~(sign | (exp << 4) | mant) & 0xff;
}

const TABLE = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const u = ~i & 0xff;
  const exp = (u >> 4) & 7;
  const v = ((((u & 0x0f) << 3) + 0x84) << exp) - 0x84;
  TABLE[i] = ((u & 0x80 ? -v : v) / 32768);
}

export function decodeMulaw(bytes: Uint8Array): Float32Array<ArrayBuffer> {
  const out = new Float32Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) out[i] = TABLE[bytes[i]];
  return out;
}

/** Rééchantillonne le micro et découpe en trames de taille fixe. */
export class VoiceEncoder {
  private acc = 0;
  private sum = 0;
  private n = 0;
  private buf: Uint8Array;
  private len = 0;
  constructor(private rate: number, private frame: number, private emit: (f: Uint8Array) => void) {
    this.buf = new Uint8Array(frame);
  }
  push(samples: Float32Array, inRate: number) {
    const step = this.rate / inRate;
    for (let i = 0; i < samples.length; i++) {
      this.sum += samples[i];
      this.n++;
      this.acc += step;
      if (this.acc >= 1) {
        this.acc -= 1;
        this.buf[this.len++] = encodeMulaw((this.sum / this.n) * 1.4);
        this.sum = 0;
        this.n = 0;
        if (this.len === this.frame) {
          this.emit(this.buf);
          this.buf = new Uint8Array(this.frame);
          this.len = 0;
        }
      }
    }
  }
  reset() {
    this.acc = this.sum = this.n = this.len = 0;
  }
}
