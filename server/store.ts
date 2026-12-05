// The workspace on disk: plans read straight from their folders (no publish step, and no
// plan's code ever runs), and the threads and tickets kept beside them. Every write goes
// through one queue, to a temporary file renamed into place.

import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Config } from './config.ts';
import type { PhaseProgress, PlanData, PlanSummary } from '../shared/api.ts';
import { awaitsAgent, openQuestions, type Comment, type Question } from '../shared/threads.ts';
import { questionsOf } from '../shared/blocks.ts';
import { KEY_PART, VIDEO_ID, validatePlan } from '../shared/validate.ts';
import { FPS, planVideo } from '../engine/timing.ts';

/** A plan's key: `<project>/<plan>`, each part lowercase letters, digits and dashes. */
export const KEY = '[a-z0-9][a-z0-9-]{0,63}/[a-z0-9][a-z0-9-]{0,63}';
export const isKey = (key: string) => new RegExp(`^${KEY}$`).test(key);

const MAX_TEXT_FILE = 2 * 1024 * 1024;

async function readText(file: string): Promise<string | null> {
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return null;
  if (info.size > MAX_TEXT_FILE) throw new Error(`${file} is over ${MAX_TEXT_FILE / 1024 / 1024} MB`);
  return readFile(file, 'utf8');
}

export async function writeAtomic(file: string, text: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, text, { mode: 0o600 });
  await rename(tmp, file);
}

export class Store {
  readonly config: Config;
  private queue: Promise<unknown> = Promise.resolve();
  private cache = new Map<string, { stamp: string; data: PlanData }>();

  constructor(config: Config) {
    this.config = config;
  }

  planDir = (key: string) => join(this.config.plansDir, key);
  mediaDir = (key: string) => join(this.planDir(key), 'media');
  commentsFile = (key: string) => join(this.config.dataDir, 'comments', `${key}.json`);
  imagesDir = (key: string) => join(this.config.dataDir, 'comment-images', key);
  ticketsFile = () => join(this.config.dataDir, 'tickets.json');

  /** Runs `fn` when every write before it is done: one write at a time, across the workspace. */
  queued<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Every plan folder with a plan.json, as `<project>/<plan>`, sorted. */
  async planKeys(): Promise<string[]> {
    const keys: string[] = [];
    const projects = await readdir(this.config.plansDir, { withFileTypes: true }).catch(() => []);
    for (const project of projects) {
      if (!project.isDirectory() || !KEY_PART.test(project.name)) continue;
      const plans = await readdir(join(this.config.plansDir, project.name), { withFileTypes: true }).catch(() => []);
      for (const plan of plans) {
        if (plan.isDirectory() && KEY_PART.test(plan.name) && existsSync(join(this.config.plansDir, project.name, plan.name, 'plan.json'))) {
          keys.push(`${project.name}/${plan.name}`);
        }
      }
    }
    return keys.sort();
  }

  /** The files a plan is read from, with their mtimes: when one changes, the plan is read again. */
  private async stampOf(key: string): Promise<{ stamp: string; newest: number }> {
    const dir = this.planDir(key);
    const files = ['plan.json', 'doc.md', 'phases.json'].map((f) => join(dir, f));
    const reports = await readdir(join(dir, 'reports')).catch(() => [] as string[]);
    files.push(...reports.filter((f) => f.endsWith('.md')).map((f) => join(dir, 'reports', f)));
    const times = await Promise.all(files.map(async (f) => (await stat(f).catch(() => null))?.mtimeMs ?? 0));
    return { stamp: files.map((f, i) => `${f}:${times[i]}`).join('|'), newest: Math.max(...times) };
  }

  /** A plan as its page reads it, or null when there is no such plan folder. */
  async plan(key: string): Promise<PlanData | null> {
    if (!isKey(key) || !existsSync(join(this.planDir(key), 'plan.json'))) return null;
    const { stamp, newest } = await this.stampOf(key);
    const cached = this.cache.get(key);
    if (cached?.stamp === stamp) return cached.data;

    const dir = this.planDir(key);
    const errors: string[] = [];
    let raw: unknown = null;
    try {
      raw = JSON.parse((await readText(join(dir, 'plan.json'))) ?? 'null');
    } catch (e) {
      errors.push(`plan.json: ${(e as Error).message}`);
    }
    const checked = errors.length ? { plan: null, errors: [] } : validatePlan(raw);
    errors.push(...checked.errors);
    const plan = checked.plan;

    const doc = await readText(join(dir, 'doc.md')).catch((e: Error) => (errors.push(e.message), null));
    const reports: Record<string, string> = {};
    for (const video of plan?.videos ?? []) {
      if (!VIDEO_ID.test(video.id)) continue;
      const text = await readText(join(dir, 'reports', `${video.id}.md`)).catch((e: Error) => (errors.push(e.message), null));
      if (text !== null) reports[video.id] = text;
    }
    let phases: Record<string, PhaseProgress> = {};
    try {
      const text = await readText(join(dir, 'phases.json'));
      if (text !== null) {
        const value: unknown = JSON.parse(text);
        if (value && typeof value === 'object' && !Array.isArray(value)) phases = value as Record<string, PhaseProgress>;
        else errors.push('phases.json: not an object of video id -> progress');
      }
    } catch (e) {
      errors.push(`phases.json: ${(e as Error).message}`);
    }

    const questions: Question[] = [
      ...(doc ? questionsOf(doc) : []),
      ...Object.entries(reports).flatMap(([videoId, text]) => questionsOf(text).map((q) => ({ ...q, videoId }))),
    ];
    const folderProject = key.split('/')[0];
    const data: PlanData = {
      key,
      project: plan?.project?.trim() || (raw as { project?: unknown } | null)?.project?.toString() || folderProject,
      plan: errors.length ? null : plan,
      errors,
      doc,
      reports,
      phases,
      questions,
      updatedAt: new Date(newest || Date.now()).toISOString(),
    };
    this.cache.set(key, { stamp, data });
    return data;
  }

  async summaries(): Promise<PlanSummary[]> {
    const list: PlanSummary[] = [];
    for (const key of await this.planKeys()) {
      const data = await this.plan(key).catch(() => null);
      if (!data) continue;
      const comments = await this.comments(key);
      const commentsTime = (await stat(this.commentsFile(key)).catch(() => null))?.mtimeMs ?? 0;
      const videos = data.plan?.videos ?? [];
      const raw = data.plan;
      list.push({
        key,
        project: data.project,
        title: raw?.title ?? key,
        summary: raw?.summary ?? null,
        videos: videos.length,
        seconds: Math.round(videos.reduce((sum, v) => sum + planVideo(v).total, 0) / FPS),
        hasDoc: data.doc !== null,
        errors: data.errors.length,
        status: raw?.status === 'completed' ? 'completed' : 'open',
        completedAt: raw?.completedAt ?? null,
        note: raw?.note ?? null,
        updatedAt: new Date(Math.max(Date.parse(data.updatedAt), commentsTime)).toISOString(),
        comments: comments.length,
        waiting: comments.filter(awaitsAgent).length,
        questions: data.questions.length,
        openQuestions: openQuestions(data.questions, comments).length,
      });
    }
    return list;
  }

  // ---- threads ----

  async comments(key: string): Promise<Comment[]> {
    try {
      const value: unknown = JSON.parse(await readFile(this.commentsFile(key), 'utf8'));
      if (!Array.isArray(value)) throw new Error(`${this.commentsFile(key)} is not a list`);
      return value as Comment[];
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw err;
    }
  }

  /** Changes a plan's threads in the queue: `fn` edits the list in place. */
  mutate<T>(key: string, fn: (comments: Comment[]) => T | Promise<T>): Promise<T> {
    return this.queued(async () => {
      const comments = await this.comments(key);
      const result = await fn(comments);
      await writeAtomic(this.commentsFile(key), `${JSON.stringify(comments, null, 2)}\n`);
      return result;
    });
  }
}
