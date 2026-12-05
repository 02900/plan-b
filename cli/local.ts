// Commands that work on the workspace's files directly, with no server: init, new, check,
// status. They only ever touch plans/ (the plan's own source), never data/.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, configFrom } from '../server/config.ts';
import { Store, isKey } from '../server/store.ts';
import { placedVideosOf } from '../shared/blocks.ts';
import { MEDIA_PATH } from '../shared/validate.ts';

export const LOCAL_USAGE = `plan-b serve                            start the server (same as pnpm serve)
plan-b init                             copy the examples into an empty workspace
plan-b new <project>/<plan> [--title <t>] [--lang <bcp47>] [--doc]
                                        a new plan folder with a plan.json to fill in
plan-b check [<project>/<plan>]         check plan.json, the media it names and the #video: links
plan-b status <project>/<plan> completed [--note <line>] [--date YYYY-MM-DD]
plan-b status <project>/<plan> open     mark a plan built (or open again)`;

const config = configFrom();

export function init(): void {
  const from = join(ROOT, 'examples', 'plans');
  let copied = 0;
  for (const project of readdirSync(from)) {
    for (const plan of readdirSync(join(from, project))) {
      const dest = join(config.plansDir, project, plan);
      if (existsSync(dest)) continue;
      cpSync(join(from, project, plan), dest, { recursive: true });
      console.log(`copied ${project}/${plan}`);
      copied += 1;
    }
  }
  console.log(copied ? `${copied} example plan(s) in ${config.plansDir}` : `the examples are already in ${config.plansDir}`);
}

function option(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
}

export function create(args: string[]): boolean {
  const title = option(args, '--title');
  const lang = option(args, '--lang') ?? 'en-US';
  const doc = args.includes('--doc');
  const key = args.find((a) => !a.startsWith('--'));
  if (!key || !isKey(key)) return false;
  const dir = join(config.plansDir, key);
  if (existsSync(dir)) {
    console.error(`${dir} exists already`);
    process.exit(1);
  }
  mkdirSync(join(dir, 'media'), { recursive: true });
  mkdirSync(join(dir, 'reports'), { recursive: true });
  const es = lang.toLowerCase().startsWith('es');
  const plan = {
    title: title ?? key.split('/')[1],
    lang,
    tracks: { '0': { color: '#e9eef6', name: es ? 'El plan' : 'The plan' }, A: { color: '#2dd4bf', name: es ? 'Primera línea' : 'First track' } },
    phases: [{ id: 'A1', track: 'A', short: es ? 'Primera fase' : 'First phase' }],
    videos: [
      {
        id: 'Plan',
        track: '0',
        title: es ? 'El plan en un vistazo' : 'The plan at a glance',
        tagline: es ? 'Qué se construye y en qué orden.' : 'What gets built, and in what order.',
        scenes: [{ kind: 'title', say: [es ? 'Este video explica el plan.' : 'This video explains the plan.'] }],
      },
    ],
  };
  writeFileSync(join(dir, 'plan.json'), `${JSON.stringify(plan, null, 2)}\n`);
  if (doc) writeFileSync(join(dir, 'doc.md'), `# ${plan.title}\n\n[Video: ${plan.videos[0].title}](#video:Plan)\n`);
  console.log(`created ${dir}`);
  return true;
}

const IMAGE_REF = /!\[[^\]]*\]\(\s*<?([^)\s>]+)>?/g;

export async function check(args: string[]): Promise<boolean> {
  const store = new Store(config);
  const only = args[0];
  if (only && !isKey(only)) return false;
  const keys = only ? [only] : await store.planKeys();
  let bad = 0;
  for (const key of keys) {
    const data = await store.plan(key);
    if (!data) {
      console.error(`${key}: no plan.json`);
      bad += 1;
      continue;
    }
    const problems = [...data.errors];
    const media = (src: string, where: string) => {
      const rel = src.replace(/^media\//, '');
      if (!src.startsWith('media/') && where !== 'scene') problems.push(`${where}: ${src} is not under media/`);
      else if (!MEDIA_PATH.test(rel)) problems.push(`${where}: ${src} is not a file the page can show`);
      else if (!existsSync(join(store.mediaDir(key), rel))) problems.push(`${where}: media/${rel} is missing`);
    };
    for (const v of data.plan?.videos ?? []) {
      for (const s of v.scenes) if (s.kind === 'images') for (const it of s.items) media(it.src, 'scene');
    }
    const texts = [...(data.doc !== null ? [['doc.md', data.doc]] : []), ...Object.entries(data.reports).map(([id, t]) => [`reports/${id}.md`, t])];
    const ids = new Set((data.plan?.videos ?? []).map((v) => v.id));
    for (const [name, text] of texts) {
      for (const m of text.matchAll(IMAGE_REF)) if (!/^[a-z]+:/i.test(m[1])) media(decodeURI(m[1]), name);
      for (const placed of placedVideosOf(text)) if (!ids.has(placed.id)) problems.push(`${name}: #video:${placed.id} is not a video of plan.json`);
    }
    if (problems.length) {
      bad += 1;
      console.log(`${key}: ${problems.length} problem(s)`);
      for (const p of problems) console.log(`  ${p}`);
    } else {
      console.log(`${key}: ok (${data.plan?.videos?.length ?? 0} video(s)${data.doc !== null ? ', a document' : ''}, ${data.questions.length} question(s))`);
    }
  }
  if (bad) process.exitCode = 1;
  return true;
}

export function status(args: string[]): boolean {
  const note = option(args, '--note');
  const date = option(args, '--date') ?? new Date().toISOString().slice(0, 10);
  const [key, to] = args;
  if (!key || !isKey(key) || (to !== 'completed' && to !== 'open')) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const file = join(config.plansDir, key, 'plan.json');
  const plan = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  delete plan.status;
  delete plan.completedAt;
  delete plan.note;
  if (to === 'completed') Object.assign(plan, { status: 'completed', completedAt: date, ...(note ? { note } : {}) });
  writeFileSync(file, `${JSON.stringify(plan, null, 2)}\n`);
  console.log(`${key}: ${to}${to === 'completed' ? ` ${date}${note ? ` (${note})` : ''}` : ''}`);
  return true;
}
