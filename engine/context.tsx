// What the scenes read from the plan being played: its tracks, phases and machines, where its
// media is served, and the words a video shows, in the plan's language.

import React, { createContext, useContext } from 'react';
import type { HostDef, PhaseDef, PlanDef, TrackDef, TrackId } from './types.ts';

export type VideoWords = {
  track: (id: string, name: string) => string;
  needs: (list: string) => string;
  needsNone: string;
  when: (cond: string) => string;
  gpu: string;
  state: { down: string; off: string; paused: string; hot: string; busy: string; free: string };
  legend: { leader: string; attack: string; guard: string; hidden: string; wall: string };
};

const ES: VideoWords = {
  track: (id, name) => `Línea ${id} · ${name}`,
  needs: (list) => `Necesita: ${list}`,
  needsNone: 'No necesita ninguna otra fase',
  when: (cond) => `Se construye cuando: ${cond}`,
  gpu: 'Tarjeta gráfica',
  state: { down: 'caído', off: 'apagado', paused: 'en pausa', hot: 'saturado', busy: 'ocupado', free: 'libre' },
  legend: { leader: 'Líder', attack: 'En ataque', guard: 'En guardia', hidden: 'Oculta', wall: 'Muro' },
};

const EN: VideoWords = {
  track: (id, name) => `Track ${id} · ${name}`,
  needs: (list) => `Needs: ${list}`,
  needsNone: 'Needs no other phase',
  when: (cond) => `Built when: ${cond}`,
  gpu: 'GPU',
  state: { down: 'down', off: 'off', paused: 'paused', hot: 'saturated', busy: 'busy', free: 'free' },
  legend: { leader: 'Leader', attack: 'Attacking', guard: 'On guard', hidden: 'Hidden', wall: 'Wall' },
};

export const wordsFor = (lang: string): VideoWords => (lang.toLowerCase().startsWith('es') ? ES : EN);

export type PlanView = {
  title: string;
  overview: string;
  tracks: Record<TrackId, TrackDef>;
  phases: PhaseDef[];
  services: Record<string, { label: string; cap?: string }>;
  hosts: HostDef[];
  words: VideoWords;
  /** The URL of a file under the plan's media/. */
  media: (src: string) => string;
};

const FALLBACK_TRACK: TrackDef = { color: '#e9eef6', name: '' };

/** A plan as the scenes read it, with every optional part filled in. */
export function viewOf(plan: PlanDef, media: (src: string) => string): PlanView {
  const tracks: Record<TrackId, TrackDef> = { '0': FALLBACK_TRACK, ...(plan.tracks ?? {}) };
  return {
    title: plan.title,
    overview: plan.overview ?? 'Plan',
    tracks: new Proxy(tracks, { get: (t, k) => (typeof k === 'string' ? (t[k] ?? FALLBACK_TRACK) : undefined) }),
    phases: plan.phases ?? [],
    services: plan.services ?? {},
    hosts: plan.hosts ?? [],
    words: wordsFor(plan.lang ?? 'en'),
    media,
  };
}

const Ctx = createContext<PlanView | null>(null);
export const PlanProvider: React.FC<{ value: PlanView; children: React.ReactNode }> = ({ value, children }) => (
  <Ctx.Provider value={value}>{children}</Ctx.Provider>
);
export function usePlan(): PlanView {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePlan: no plan');
  return v;
}
