import type { Tone } from './types.ts';

export const C = {
  bg: '#0b0f17',
  panel: '#141a26',
  panel2: '#1b2332',
  border: '#2a3548',
  text: '#e9eef6',
  dim: '#8d99ad',
  ok: '#4ade80',
  bad: '#f87171',
  warn: '#fbbf24',
  info: '#60a5fa',
};

export const TONE: Record<Tone, string> = { ok: C.ok, bad: C.bad, warn: C.warn, info: C.info, dim: C.dim };

export const WORK: Record<string, string> = { A: '#60a5fa', B: '#f59e0b', C: '#c084fc', D: '#4ade80' };

export const FONT = 'system-ui, "Segoe UI", Roboto, sans-serif';
export const MONO = 'ui-monospace, "Cascadia Mono", Menlo, Consolas, monospace';
