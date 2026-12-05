// The agent's side of the threads.

import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { call, download, textOf } from './api.ts';
import { IMAGE_NAME } from '../shared/images.ts';
import type { Comment } from '../shared/threads.ts';
import type { PlanData, PlanSummary } from '../shared/api.ts';

const KINDS: Record<string, string> = { heading: 'heading', paragraph: 'paragraph', listItem: 'list item', table: 'table', code: 'code', blockquote: 'quote' };
const short = (text: string, n: number) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

/** Where a thread sits: a beat of a video, or a block of a text. */
function where(c: Comment, plan?: PlanData): string {
  if (c.block) {
    const kind = c.block.question ? 'question for the owner' : (KINDS[c.block.kind] ?? c.block.kind);
    return `${c.videoId ? `report ${c.videoId} ` : ''}§ ${c.block.section || '(before the first heading)'} · ${kind} · "${short(c.block.excerpt, 70)}"`;
  }
  const at = c.at ?? { scene: 0, beat: 0 };
  const video = plan?.plan?.videos?.find((v) => v.id === c.videoId);
  const beat = video?.scenes[at.scene]?.say[at.beat];
  const said = beat === undefined ? '' : `  "${short(typeof beat === 'string' ? beat : beat.t, 70)}"`;
  return `${c.videoId} @ scene ${at.scene + 1}, line ${at.beat + 1}${said}`;
}

const imagesOf = (c: Comment): string[] => [...(c.images ?? []), ...(c.replies ?? []).flatMap((r) => r.images ?? [])];
const imageLine = (images: string[] | undefined) =>
  images?.length ? `\n  [${images.length} image${images.length === 1 ? '' : 's'}: ${images.join(', ')}]` : '';

export const THREADS_USAGE = `plan-b plans                            every plan, with how many threads wait
plan-b threads <key> [pending|all]      the threads waiting for an answer (or all), in full
plan-b threads <key> answer <id> <file|->
                                        append the text of <file> (or stdin) as the agent's message
plan-b threads <key> images <id|pending|all> [<dir>]
                                        download the owner's images of a thread and print their paths`;

export async function plans(): Promise<void> {
  for (const p of await call<PlanSummary[]>('/agent/plans')) {
    const flags = [
      p.status === 'completed' ? `completed${p.completedAt ? ` ${p.completedAt}` : ''}` : '',
      p.openQuestions ? `${p.openQuestions} open question${p.openQuestions === 1 ? '' : 's'}` : '',
      p.errors ? `${p.errors} error${p.errors === 1 ? '' : 's'} in plan.json` : '',
    ].filter(Boolean);
    console.log(`${p.key.padEnd(36)} ${String(p.waiting).padStart(2)} waiting  ${String(p.comments).padStart(3)} threads  ${p.title}${flags.length ? `  [${flags.join('; ')}]` : ''}`);
  }
}

export async function threads(args: string[]): Promise<boolean> {
  const [key, command = 'pending', id, extra] = args;
  if (!key || !/^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/.test(key)) return false;

  if (command === 'pending' || command === 'all') {
    const [list, plan] = await Promise.all([call<Comment[]>(`/agent/threads/${key}${command === 'all' ? '?all' : ''}`), call<PlanData>(`/agent/plans/${key}`)]);
    for (const c of list) {
      console.log(`\n=== ${c.id}  ${where(c, plan)}`);
      if (c.quote) console.log(`quote: "${c.quote.text}"`);
      console.log(`owner: ${c.text || '(no text)'}${imageLine(c.images)}`);
      if (c.answer) console.log(`agent: ${c.answer}`);
      for (const r of c.replies ?? []) console.log(`${r.author === 'user' ? 'owner' : 'agent'}: ${r.text || '(no text)'}${imageLine(r.images)}`);
      if (imagesOf(c).length) console.log(`(to look at the images: plan-b threads ${key} images ${c.id})`);
    }
    console.log(`\n${list.length} thread(s)${command === 'pending' ? ' waiting for an answer' : ''} in ${key}`);
    return true;
  }
  if (command === 'answer' && id && extra) {
    const c = await call<Comment>(`/agent/threads/${key}`, { id, text: textOf(extra) });
    console.log(`answered ${c.id} (${where(c)})`);
    return true;
  }
  if (command === 'images' && id) {
    const list = await call<Comment[]>(`/agent/threads/${key}${id === 'pending' ? '' : '?all'}`);
    const chosen = id === 'pending' || id === 'all' ? list : list.filter((c) => c.id === id);
    if (!chosen.length) {
      console.error(`no such thread in ${key}`);
      process.exit(1);
    }
    const dir = resolve(extra ?? join(tmpdir(), 'plan-b-images', key));
    let n = 0;
    for (const c of chosen) {
      for (const name of imagesOf(c)) {
        if (!IMAGE_NAME.test(name)) continue; // never a server-given name in a path unless it has the server's shape
        const file = join(dir, name);
        if (!existsSync(file)) {
          const bytes = await download(`/agent/comment-images/${key}/${name}`);
          if (!bytes) {
            console.error(`missing: ${name} (${c.id})`);
            continue;
          }
          mkdirSync(dir, { recursive: true });
          writeFileSync(`${file}.tmp`, bytes);
          renameSync(`${file}.tmp`, file);
        }
        console.log(`${file}  (${c.id})`);
        n += 1;
      }
    }
    console.log(`${n} image(s) in ${dir}`);
    return true;
  }
  return false;
}
