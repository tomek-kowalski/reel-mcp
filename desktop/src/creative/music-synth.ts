/**
 * Procedural, royalty-free background music. The tracks are synthesized from scratch at build
 * time (no samples, no third-party recordings), so they can be used without licensing questions.
 */
export type Mood = 'calm' | 'upbeat' | 'elegant';

interface Spec {
  bpm: number;
  bars: number;
  root: number; // MIDI note of the key
  progression: number[][]; // chord tones relative to root, one chord per bar
  drums: boolean;
  pluck: boolean;
  padLevel: number;
}

const SPECS: Record<Mood, Spec> = {
  calm: { bpm: 80, bars: 12, root: 57, progression: [[0, 3, 7, 10], [-4, 0, 3, 7], [-7, -3, 0, 5], [-2, 2, 5, 9]], drums: false, pluck: true, padLevel: 0.22 },
  upbeat: { bpm: 116, bars: 16, root: 60, progression: [[0, 4, 7, 11], [7, 11, 14, 17], [9, 12, 16, 19], [5, 9, 12, 16]], drums: true, pluck: true, padLevel: 0.14 },
  elegant: { bpm: 92, bars: 12, root: 62, progression: [[0, 4, 7, 14], [-3, 0, 4, 9], [5, 9, 12, 16], [7, 11, 14, 17]], drums: false, pluck: true, padLevel: 0.18 },
};

const midiHz = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** Returns interleaved stereo float samples in [-1, 1]. */
export function synthesize(mood: Mood, sampleRate = 48_000): Float32Array {
  const s = SPECS[mood];
  const beat = 60 / s.bpm;
  const barLen = beat * 4;
  const total = Math.round(barLen * s.bars * sampleRate);
  const L = new Float32Array(total);
  const R = new Float32Array(total);
  let seed = 12345;
  const noise = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x3fffffff - 1;
  };
  const add = (startSec: number, durSec: number, fn: (t: number, i: number) => number, pan = 0) => {
    const start = Math.floor(startSec * sampleRate);
    const len = Math.floor(durSec * sampleRate);
    const gl = Math.cos(((pan + 1) * Math.PI) / 4);
    const gr = Math.sin(((pan + 1) * Math.PI) / 4);
    for (let i = 0; i < len && start + i < total; i++) {
      const v = fn(i / sampleRate, i);
      L[start + i]! += v * gl;
      R[start + i]! += v * gr;
    }
  };

  for (let bar = 0; bar < s.bars; bar++) {
    const chord = s.progression[bar % s.progression.length]!;
    const t0 = bar * barLen;
    // Pad: detuned sines with slow attack/release.
    chord.forEach((n, k) => {
      const f = midiHz(s.root + n);
      add(t0, barLen, (t) => {
        const env = Math.min(1, t / 0.6) * Math.min(1, (barLen - t) / 0.5);
        return s.padLevel * 0.25 * env * (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 1.003 * t) + 0.25 * Math.sin(2 * Math.PI * f * 2 * t));
      }, k % 2 === 0 ? -0.4 : 0.4);
    });
    // Bass on beats 1 and 3.
    const bassF = midiHz(s.root + chord[0]! - 24);
    for (const b of [0, 2]) {
      add(t0 + b * beat, beat * 1.8, (t) => 0.32 * Math.exp(-t * 1.8) * Math.min(1, t / 0.01) * (Math.sin(2 * Math.PI * bassF * t) + 0.3 * Math.sin(4 * Math.PI * bassF * t)));
    }
    // Plucked arpeggio (eighth notes).
    if (s.pluck) {
      for (let e = 0; e < 8; e++) {
        const n = chord[(e * (mood === 'upbeat' ? 1 : 3)) % chord.length]! + 12;
        const f = midiHz(s.root + n);
        add(t0 + (e * beat) / 2, beat * 1.2, (t) => (mood === 'calm' ? 0.07 : 0.1) * Math.exp(-t * (mood === 'elegant' ? 3 : 5)) * Math.min(1, t / 0.004) * (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * f * 2 * t) + 0.12 * Math.sin(2 * Math.PI * f * 3 * t)), e % 2 === 0 ? -0.25 : 0.25);
      }
    }
    // Drums: kick on every beat, clap on 2 and 4, hats on eighths.
    if (s.drums) {
      for (let b = 0; b < 4; b++) {
        add(t0 + b * beat, 0.35, (t) => 0.55 * Math.exp(-t * 9) * Math.sin(2 * Math.PI * (45 + 90 * Math.exp(-t * 30)) * t));
        if (b % 2 === 1) add(t0 + b * beat, 0.2, (t) => 0.16 * Math.exp(-t * 22) * noise());
      }
      for (let e = 0; e < 8; e++) {
        let prev = 0;
        add(t0 + (e * beat) / 2, 0.06, (t) => {
          const n = noise();
          const hp = n - prev;
          prev = n;
          return 0.05 * Math.exp(-t * 60) * hp;
        }, 0.3);
      }
    }
  }
  // Fade the loop edges, soft-limit and interleave.
  const fade = Math.floor(0.02 * sampleRate);
  const out = new Float32Array(total * 2);
  for (let i = 0; i < total; i++) {
    const edge = Math.min(1, i / fade, (total - 1 - i) / fade);
    out[i * 2] = Math.tanh(L[i]! * 1.2) * 0.85 * edge;
    out[i * 2 + 1] = Math.tanh(R[i]! * 1.2) * 0.85 * edge;
  }
  return out;
}

export function toWav(samples: Float32Array, sampleRate = 48_000): Buffer {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i]! * 32767))), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0, 'latin1');
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVEfmt ', 8, 'latin1');
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(sampleRate, 24);
  h.writeUInt32LE(sampleRate * 4, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36, 'latin1');
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}
