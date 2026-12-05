// The owner's side of the threads (/api/comments/<key>) and the images in them
// (/api/comment-images/<key>[/<name>]).
//
// Images: the owner attaches PNG, JPEG, WebP or GIF images to a comment or a reply. Each is
// uploaded first, checked by its first bytes (never by the type the browser declares), and
// stored as data/comment-images/<key>/<uuid>.<ext>, a name the server makes; the message then
// names it. Deleting the message deletes its images. An upload no message names within a day
// is removed (sweepImages).

import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { Store } from './store.ts';
import { INERT_CSP, fail, isJson, noContent, readJson, send, sendFile } from './http.ts';
import { IMAGE_NAME } from '../shared/images.ts';
import type { BeatAnchor, BlockAnchor, Comment, QuoteAnchor, Reply } from '../shared/threads.ts';
import type { PlanData } from '../shared/api.ts';

export const MAX_TEXT = 4000;
export const MAX_ANSWER = 40_000;
const MAX_IMAGE = 10 * 1024 * 1024;
const MAX_IMAGES = 8;
const ORPHAN_AGE_MS = 24 * 60 * 60 * 1000;
/** At most this many images of a plan wait in open boxes, named by no message yet. */
const MAX_UNSENT_IMAGES = 32;
const BLOCK_KINDS = new Set(['heading', 'paragraph', 'listItem', 'table', 'code', 'blockquote']);
const IMAGE_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
const IMAGE_EXTS = new Set(['.png', '.jpg', '.webp', '.gif']);

/** The extension of the image type these bytes start with, or null for anything else (an SVG, a renamed file). */
export function sniffImage(bytes: Buffer): string | null {
  const ascii = (at: number, text: string) => bytes.subarray(at, at + text.length).toString('latin1') === text;
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes.length >= 12 && ascii(0, 'RIFF') && ascii(8, 'WEBP')) return 'webp';
  if (bytes.length >= 6 && (ascii(0, 'GIF87a') || ascii(0, 'GIF89a'))) return 'gif';
  return null;
}

export const imagesOf = (c: Comment): string[] => [...(c.images ?? []), ...(c.replies ?? []).flatMap((r) => r.images ?? [])];
const namedImages = (comments: Comment[]) => new Set(comments.flatMap(imagesOf));

/** The `images` of a request: a list of image names, or the reason it does not fit. Absent is none. */
function imageList(value: unknown): string[] | string {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_IMAGES) return `images must be a list of at most ${MAX_IMAGES}`;
  if (!value.every((v) => typeof v === 'string' && IMAGE_NAME.test(v))) return 'bad image name';
  if (new Set(value).size !== value.length) return 'an image is named twice';
  return value as string[];
}

function imagesProblem(store: Store, key: string, images: string[], comments: Comment[]): string | null {
  const named = namedImages(comments);
  for (const name of images) {
    if (!existsSync(join(store.imagesDir(key), name))) return `image ${name} was not uploaded`;
    if (named.has(name)) return `image ${name} belongs to another message`;
  }
  return null;
}

export async function removeImages(store: Store, key: string, names: string[]): Promise<void> {
  await Promise.all(names.filter((n) => IMAGE_NAME.test(n)).map((n) => rm(join(store.imagesDir(key), n), { force: true })));
}

async function readImage(req: IncomingMessage): Promise<{ bytes: Buffer; ext: string } | { status: number; error: string }> {
  const tooBig = { status: 413, error: `an image is at most ${MAX_IMAGE / 1024 / 1024} MB` };
  const length = Number(req.headers['content-length']);
  if (Number.isFinite(length) && length > MAX_IMAGE) return tooBig;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_IMAGE) return tooBig;
    chunks.push(chunk as Buffer);
  }
  const bytes = Buffer.concat(chunks);
  if (!bytes.length) return { status: 400, error: 'empty image' };
  const ext = sniffImage(bytes);
  if (!ext) return { status: 415, error: 'not a PNG, JPEG, WebP or GIF image' };
  return { bytes, ext };
}

/** Removes the plan's images no message names that are older than a day; returns how many unnamed ones are left. */
async function sweepImages(store: Store, key: string): Promise<number> {
  const dir = store.imagesDir(key);
  if (!existsSync(dir)) return 0;
  const named = namedImages(await store.comments(key));
  const now = Date.now();
  let left = 0;
  for (const name of await readdir(dir)) {
    if (named.has(name)) continue;
    const info = await stat(join(dir, name)).catch(() => null);
    if (info && now - info.mtimeMs > ORPHAN_AGE_MS) await rm(join(dir, name), { force: true });
    else if (info) left += 1;
  }
  return left;
}

/** Serves an image of a thread, to the owner or the agent: it runs nothing, whatever it holds. */
export function serveImage(req: IncomingMessage, res: ServerResponse, store: Store, key: string, name: string): Promise<void> {
  if (!IMAGE_NAME.test(name)) return Promise.resolve(fail(res, 404, 'not found'));
  return sendFile(req, res, join(store.imagesDir(key), name), {
    cache: 'private, max-age=31536000, immutable',
    types: IMAGE_EXTS,
    headers: { 'content-security-policy': INERT_CSP },
  });
}

/** /api/comment-images/<key>[/<name>]: upload (POST), read (GET), and remove one no message names yet (DELETE). */
export async function imagesApi(req: IncomingMessage, res: ServerResponse, store: Store, key: string, name: string | undefined): Promise<void> {
  if (req.method === 'GET' || req.method === 'HEAD') {
    return name === undefined ? fail(res, 405, 'method not allowed') : serveImage(req, res, store, key, name);
  }
  if (req.method === 'POST' && name === undefined) {
    const declared = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (!Object.values(IMAGE_TYPES).includes(declared)) return fail(res, 415, 'send a PNG, JPEG, WebP or GIF image');
    const image = await readImage(req);
    if ('error' in image) return fail(res, image.status, image.error);
    const saved = await store.queued(async () => {
      if (!(await store.plan(key))) return null;
      if ((await sweepImages(store, key)) >= MAX_UNSENT_IMAGES) return 'full' as const;
      const file = `${randomUUID()}.${image.ext}`;
      await mkdir(store.imagesDir(key), { recursive: true });
      await writeFile(join(store.imagesDir(key), file), image.bytes, { flag: 'wx', mode: 0o600 });
      return file;
    });
    if (saved === 'full') return fail(res, 429, `${MAX_UNSENT_IMAGES} images of this plan wait to be sent: send or remove some first`);
    return saved ? send(res, 201, { name: saved, type: IMAGE_TYPES[image.ext], bytes: image.bytes.length }) : fail(res, 404, 'unknown plan');
  }
  if (req.method === 'DELETE' && name !== undefined) {
    if (!IMAGE_NAME.test(name)) return fail(res, 404, 'not found');
    const result = await store.queued(async () => {
      if (namedImages(await store.comments(key)).has(name)) return 'named' as const;
      await rm(join(store.imagesDir(key), name), { force: true });
      return 'removed' as const;
    });
    return result === 'named' ? fail(res, 409, 'a message has this image: delete the message') : noContent(res);
  }
  fail(res, 405, 'method not allowed');
}

// ---- anchors, checked for shape and size only ----

function blockAnchor(value: unknown): BlockAnchor | null {
  if (!value || typeof value !== 'object') return null;
  const { kind, section, hash, excerpt, question } = value as Record<string, unknown>;
  if (typeof kind !== 'string' || !BLOCK_KINDS.has(kind)) return null;
  if (typeof section !== 'string' || section.length > 300) return null;
  if (typeof hash !== 'string' || !/^[0-9a-f]{8}$/.test(hash)) return null;
  if (typeof excerpt !== 'string' || excerpt.length > 300) return null;
  return { kind: kind as BlockAnchor['kind'], section, hash, excerpt, ...(question === true ? { question: true as const } : {}) };
}

function quoteAnchor(value: unknown): QuoteAnchor | null {
  if (!value || typeof value !== 'object') return null;
  const { text, prefix, suffix, offset } = value as Record<string, unknown>;
  if (typeof text !== 'string' || !text.trim() || text.length > 1000) return null;
  if (typeof prefix !== 'string' || prefix.length > 100 || typeof suffix !== 'string' || suffix.length > 100) return null;
  if (typeof offset !== 'number' || !Number.isInteger(offset) || offset < 0 || offset > 1_000_000) return null;
  return { text, prefix, suffix, offset };
}

/** A beat of a video that exists. */
function beatAnchor(value: unknown, data: PlanData, videoId: string): BeatAnchor | null {
  if (!value || typeof value !== 'object') return null;
  const { scene, beat } = value as Record<string, unknown>;
  const video = data.plan?.videos?.find((v) => v.id === videoId);
  if (!video || !Number.isInteger(scene) || !Number.isInteger(beat)) return null;
  const s = video.scenes[scene as number];
  return s && (beat as number) >= 0 && (beat as number) < s.say.length ? { scene: scene as number, beat: beat as number } : null;
}

/** /api/comments/<key>: list (GET), add a comment or a reply (POST), delete one of the owner's (DELETE). */
export async function commentsApi(req: IncomingMessage, res: ServerResponse, store: Store, key: string, url: URL): Promise<void> {
  const data = await store.plan(key);
  if (!data) return fail(res, 404, 'unknown plan');
  if (req.method === 'GET') return send(res, 200, await store.comments(key));

  if (req.method === 'POST') {
    if (!isJson(req)) return fail(res, 415, 'send JSON');
    const body = await readJson(req);
    if (!body) return fail(res, 400, 'send a JSON object');
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const images = imageList(body.images);
    if (typeof images === 'string') return fail(res, 400, images);
    if ((!text && !images.length) || text.length > MAX_TEXT) return fail(res, 400, `text must be 1-${MAX_TEXT} characters`);
    const withImages = images.length ? { images } : {};
    const now = new Date().toISOString();

    if (body.parentId !== undefined) {
      if (typeof body.parentId !== 'string') return fail(res, 400, 'bad parentId');
      const parentId = body.parentId;
      const reply: Reply = { id: randomUUID(), author: 'user', text, ...withImages, createdAt: now };
      const updated = await store.mutate(key, (comments) => {
        const problem = imagesProblem(store, key, images, comments);
        if (problem) return problem;
        const parent = comments.find((c) => c.id === parentId);
        if (parent) parent.replies = [...(parent.replies ?? []), reply];
        return parent ?? null;
      });
      if (typeof updated === 'string') return fail(res, 400, updated);
      return updated ? send(res, 201, updated) : fail(res, 404, 'not found');
    }

    const videoId = body.videoId;
    if (videoId !== undefined && (typeof videoId !== 'string' || !data.plan?.videos?.some((v) => v.id === videoId))) return fail(res, 400, 'unknown videoId');
    let comment: Comment;
    if (body.block !== undefined) {
      // On a block of the document, or of a video's report (then videoId is the report's).
      const block = blockAnchor(body.block);
      if (!block) return fail(res, 400, 'bad block');
      const quote = body.quote === undefined ? undefined : quoteAnchor(body.quote);
      if (quote === null) return fail(res, 400, 'bad quote');
      if (videoId === undefined ? data.doc === null : !Object.hasOwn(data.reports, videoId as string)) return fail(res, 400, 'no such text');
      comment = { id: randomUUID(), ...(videoId ? { videoId: videoId as string } : {}), block, ...(quote ? { quote } : {}), text, ...withImages, createdAt: now, answer: null };
    } else {
      if (typeof videoId !== 'string') return fail(res, 400, 'a comment needs a block or a videoId');
      const at = beatAnchor(body.at, data, videoId);
      if (!at) return fail(res, 400, 'bad at: {scene, beat} of the video');
      comment = { id: randomUUID(), videoId, at, text, ...withImages, createdAt: now, answer: null };
    }
    const problem = await store.mutate(key, (comments) => {
      const p = imagesProblem(store, key, images, comments);
      if (!p) comments.push(comment);
      return p;
    });
    return problem ? fail(res, 400, problem) : send(res, 201, comment);
  }

  if (req.method === 'DELETE') {
    const id = url.searchParams.get('id');
    const replyId = url.searchParams.get('replyId');
    if (!id) return fail(res, 400, 'id required');
    if (replyId) {
      // Only the owner's own replies can be removed; the agent's stay.
      let gone: string[] = [];
      const updated = await store.mutate(key, (comments) => {
        const parent = comments.find((c) => c.id === id);
        const i = parent?.replies?.findIndex((r) => r.id === replyId && r.author === 'user') ?? -1;
        if (!parent || i < 0) return null;
        gone = parent.replies?.splice(i, 1)[0]?.images ?? [];
        return parent;
      });
      await removeImages(store, key, gone);
      return updated ? send(res, 200, updated) : fail(res, 404, 'not found');
    }
    const removed = await store.mutate(key, (comments) => {
      const i = comments.findIndex((c) => c.id === id);
      return i >= 0 ? comments.splice(i, 1)[0] : null;
    });
    if (!removed) return fail(res, 404, 'not found');
    await removeImages(store, key, imagesOf(removed));
    return noContent(res);
  }
  fail(res, 405, 'method not allowed');
}
