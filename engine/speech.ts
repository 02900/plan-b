// Caption text -> what the voice says. A plan's own respellings (`speech` in plan.json) run
// first; then, for a Spanish voice, a few common terms the system voices tend to misread.

import type { Beat, SpeechRule } from './types.ts';

type Rule = [RegExp, string | ((...m: string[]) => string)];

const NUM = [
  'cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez',
  'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte',
];
const LETTER: Record<string, string> = {
  A: 'a', B: 'be', C: 'ce', D: 'de', E: 'e', F: 'efe', G: 'ge', H: 'hache', I: 'i', J: 'jota', K: 'ka',
  L: 'ele', M: 'eme', N: 'ene', O: 'o', P: 'pe', Q: 'cu', R: 'erre', S: 'ese', T: 'te', U: 'u', V: 'uve',
  W: 'doble uve', X: 'equis', Y: 'ye', Z: 'zeta',
};

const SPANISH: Rule[] = [
  // Phase ids: "A1" -> "a uno", "F12" -> "efe doce".
  [/\b([A-Z])(\d{1,2})\b/g, (m, l, d) => (Number(d) < NUM.length ? `${LETTER[l]} ${NUM[Number(d)]}` : m)],
  [/\bPRs\b/g, 'pe erres'],
  [/\bPR\b/g, 'pe erre'],
  [/\bGPU\b/g, 'ge pe u'],
  [/\bCPU\b/g, 'ce pe u'],
  [/\bURL\b/g, 'u erre ele'],
  [/\bLLM\b/g, 'ele ele eme'],
];

const ALWAYS: Rule[] = [[/[«»"`]/g, ''], [/\s+/g, ' ']];

export const captionOf = (b: Beat): string => (typeof b === 'string' ? b : b.t);

/** A plan's rules as regular expressions. A rule that does not compile is skipped (`check` reports it). */
export function compileRules(rules: SpeechRule[] = []): Rule[] {
  const out: Rule[] = [];
  for (const [pattern, to, flags] of rules) {
    try {
      out.push([new RegExp(pattern, flags ?? 'g'), to]);
    } catch {
      // validate.ts names it
    }
  }
  return out;
}

export function speechOf(b: Beat, lang = 'en', planRules: Rule[] = []): string {
  if (typeof b !== 'string' && b.say !== undefined) return b.say;
  let s: string = typeof b === 'string' ? b : b.t;
  const rules = [...planRules, ...(lang.toLowerCase().startsWith('es') ? SPANISH : []), ...ALWAYS];
  for (const [re, to] of rules) s = typeof to === 'string' ? s.replace(re, to) : s.replace(re, to);
  return s.trim();
}
