// Checks a plan.json before anything reads it: the server shows the errors on the plan's page
// instead of the plan, and `plan-b check` prints them. The scenes trust what passes here.

import type { PlanDef } from '../engine/types.ts';

export const KEY_PART = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const VIDEO_ID = /^[A-Za-z0-9][A-Za-z0-9-]{0,39}$/;
/** A file under a plan's media/: relative, no `..`, a type the server serves. */
export const MEDIA_PATH = /^(?!.*(?:^|\/)\.)[A-Za-z0-9_][A-Za-z0-9._ -]*(?:\/[A-Za-z0-9_][A-Za-z0-9._ -]*)*\.(png|jpe?g|webp|gif|mp4|webm)$/i;
const COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TONES = new Set(['ok', 'bad', 'warn', 'info', 'dim']);

/** What each scene kind must have besides `say`: arrays that must be there. */
const NEEDS: Record<string, string[]> = {
  title: [],
  map: ['steps'],
  bullets: ['items'],
  machines: ['steps'],
  gantt: ['panels'],
  terminal: ['lines'],
  table: ['cols', 'rows'],
  flow: ['nodes', 'edges'],
  cards: ['cards'],
  board: ['steps'],
  hexboard: ['steps'],
  images: ['items'],
};
export const SCENE_KINDS = Object.keys(NEEDS);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';

export function validatePlan(raw: unknown): { plan: PlanDef | null; errors: string[] } {
  const errors: string[] = [];
  const err = (where: string, what: string) => errors.push(`${where}: ${what}`);
  if (!isObj(raw)) return { plan: null, errors: ['plan.json: not a JSON object'] };

  if (!isStr(raw.title) || !raw.title.trim()) err('title', 'missing');
  for (const k of ['project', 'summary', 'lang', 'doc', 'overview', 'note'] as const) {
    if (raw[k] !== undefined && !isStr(raw[k])) err(k, 'must be text');
  }
  if (raw.status !== undefined && raw.status !== 'completed') err('status', 'only "completed" (or nothing, for open)');
  if (raw.completedAt !== undefined && !(isStr(raw.completedAt) && DAY.test(raw.completedAt))) err('completedAt', 'must be YYYY-MM-DD');

  if (raw.speech !== undefined) {
    if (!Array.isArray(raw.speech)) err('speech', 'must be a list of [pattern, replacement, flags?]');
    else
      raw.speech.forEach((r, i) => {
        if (!Array.isArray(r) || r.length < 2 || r.length > 3 || !r.every(isStr)) return err(`speech[${i}]`, 'must be [pattern, replacement, flags?]');
        try {
          new RegExp(r[0], r[2] ?? 'g');
        } catch (e) {
          err(`speech[${i}]`, (e as Error).message);
        }
      });
  }

  const tracks = new Set<string>(['0']);
  if (raw.tracks !== undefined) {
    if (!isObj(raw.tracks)) err('tracks', 'must be an object of id -> {color, name}');
    else
      for (const [id, t] of Object.entries(raw.tracks)) {
        tracks.add(id);
        if (!isObj(t) || !isStr(t.name) || !isStr(t.color) || !COLOR.test(t.color)) err(`tracks.${id}`, 'needs a name and a color like #2dd4bf');
      }
  }
  if (raw.phases !== undefined) {
    if (!Array.isArray(raw.phases)) err('phases', 'must be a list');
    else
      raw.phases.forEach((p, i) => {
        if (!isObj(p) || !isStr(p.id) || !isStr(p.short) || !isStr(p.track)) return err(`phases[${i}]`, 'needs id, track and short');
        if (!tracks.has(p.track)) err(`phases[${i}]`, `unknown track "${p.track}"`);
      });
  }
  if (raw.hosts !== undefined && !Array.isArray(raw.hosts)) err('hosts', 'must be a list');
  if (raw.services !== undefined && !isObj(raw.services)) err('services', 'must be an object');

  if (raw.videos !== undefined) {
    if (!Array.isArray(raw.videos)) err('videos', 'must be a list');
    else {
      const seen = new Set<string>();
      raw.videos.forEach((v, i) => {
        const where = `videos[${i}]`;
        if (!isObj(v)) return err(where, 'must be an object');
        if (!isStr(v.id) || !VIDEO_ID.test(v.id)) return err(where, 'id must be letters, digits and dashes (at most 40)');
        const at = `video ${v.id}`;
        if (seen.has(v.id)) err(at, 'id used twice');
        seen.add(v.id);
        if (v.code !== undefined && !(isStr(v.code) && /^\S{1,6}$/.test(v.code))) err(at, 'code must be one word of 1 to 6 characters');
        if (!isStr(v.track) || !tracks.has(v.track)) err(at, `unknown track "${String(v.track)}" (add it to tracks)`);
        if (!isStr(v.title)) err(at, 'missing title');
        if (!isStr(v.tagline)) err(at, 'missing tagline');
        if (v.needs !== undefined && !(Array.isArray(v.needs) && v.needs.every(isStr))) err(at, 'needs must be a list of phase ids');
        if (!Array.isArray(v.scenes) || v.scenes.length === 0) return err(at, 'needs at least one scene');
        v.scenes.forEach((s, si) => checkScene(s, `${at}, scene ${si + 1}`, err));
      });
    }
  }
  return { plan: errors.length ? null : (raw as unknown as PlanDef), errors };
}

function checkScene(s: unknown, where: string, err: (where: string, what: string) => void): void {
  if (!isObj(s)) return err(where, 'must be an object');
  if (!isStr(s.kind) || !(s.kind in NEEDS)) return err(where, `kind must be one of ${SCENE_KINDS.join(', ')}`);
  if (s.title !== undefined && !isStr(s.title)) err(where, 'title must be text');
  if (!Array.isArray(s.say) || s.say.length === 0) return err(where, 'needs at least one narration beat in "say"');
  s.say.forEach((b, bi) => {
    if (isStr(b) ? !b.trim() : !(isObj(b) && isStr(b.t) && (b.say === undefined || isStr(b.say)))) err(where, `beat ${bi + 1} must be text or {t, say?, who?, color?}`);
  });
  for (const key of NEEDS[s.kind]) if (!Array.isArray(s[key]) || (s[key] as unknown[]).length === 0) err(where, `${s.kind} needs a non-empty "${key}"`);
  if (s.kind === 'flow' && !(Number.isInteger(s.cols) && Number.isInteger(s.rows))) err(where, 'flow needs whole numbers "cols" and "rows"');
  if (s.kind === 'gantt' && typeof s.total !== 'number') err(where, 'gantt needs a number "total"');
  if (s.kind === 'images' && Array.isArray(s.items)) {
    s.items.forEach((it, k) => {
      if (!isObj(it) || !isStr(it.src) || !MEDIA_PATH.test(it.src) || !/\.(png|jpe?g|webp|gif)$/i.test(it.src)) err(where, `image ${k + 1}: src must be a png, jpg, webp or gif under media/`);
      if (isObj(it) && it.tone !== undefined && !TONES.has(String(it.tone))) err(where, `image ${k + 1}: unknown tone`);
    });
  }
  if ((s.kind === 'map' || s.kind === 'machines' || s.kind === 'board' || s.kind === 'hexboard') && Array.isArray(s.steps)) {
    s.steps.forEach((st, k) => {
      if (!isObj(st)) return err(where, `step ${k + 1} must be an object`);
      if (s.kind === 'map' && !Array.isArray(st.on)) err(where, `step ${k + 1} needs "on"`);
      if ((s.kind === 'board' || s.kind === 'hexboard') && !Array.isArray(st.pieces)) err(where, `step ${k + 1} needs "pieces"`);
    });
  }
}
