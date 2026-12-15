import { createContext } from 'react';

export const TeacherSettings = createContext({});
export const presets = Object.freeze({
  low: { maxDpr: 1, maxFps: 30, pixels: 600000 },
  balanced: { maxDpr: 1.5, maxFps: 60, pixels: 1500000 },
  high: { maxDpr: 1.5, maxFps: 60, pixels: 3200000 },
});

export function pixelRatio(quality, width, height, dpr) {
  const { maxDpr, pixels } = presets[quality];
  return Math.min(maxDpr, dpr || 1, Math.sqrt(pixels / Math.max(1, width * height)));
}

// Use sustained throughput, ignoring startup, tab switches and paused media.
// Automatic adaptation never exceeds the student's chosen ceiling.
export class QualityBudget {
  configure(quality, automatic, hardware = {}) {
    this.ceiling = Object.hasOwn(presets, quality) ? quality : 'balanced';
    this.automatic = automatic;
    this.current = automatic && (hardware.deviceMemory <= 2 || hardware.hardwareConcurrency <= 2)
      ? 'low' : this.ceiling;
    this.reset();
  }
  reset() { this.start = 0; this.frames = 0; this.good = 0; }
  sample(now) {
    if (!this.automatic) return false;
    if (!this.start) this.start = now;
    this.frames++;
    if (now - this.start < 3000) return false;
    const fps = (this.frames - 1) * 1000 / (now - this.start);
    const before = this.current;
    this.start = now;
    this.frames = 1;
    this.good = fps >= (before === 'low' ? 28 : 53) ? this.good + 1 : 0;
    if (fps < 22) this.current = before === 'high' ? 'balanced' : 'low';
    else if (this.good >= 5 && before !== this.ceiling) {
      this.current = before === 'low' ? 'balanced' : 'high';
      this.good = 0;
    }
    return before !== this.current;
  }
}
