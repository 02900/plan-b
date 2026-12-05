// The server's rules, against a real server on a free port with a throwaway workspace.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createApp } from '../server/app.ts';
import { configFrom } from '../server/config.ts';

let port = 0;
let token = '';
let stop = () => {};
const dir = mkdtempSync(join(tmpdir(), 'plan-b-test-'));

before(async () => {
  cpSync(new URL('../examples/plans', import.meta.url), join(dir, 'plans'), { recursive: true });
  writeFileSync(join(dir, 'outside.png'), 'not for the page');
  symlinkSync(join(dir, 'outside.png'), join(dir, 'plans/demo/tour/media/link.png'));
  writeFileSync(join(dir, 'plans/demo/tour/media/logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  const app = await createApp(configFrom({}, { workspace: dir, port: 0 }));
  token = app.token;
  await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done));
  const address = app.server.address();
  port = typeof address === 'object' && address ? address.port : 0;
  stop = () => app.server.close();
});
after(() => {
  stop();
  rmSync(dir, { recursive: true, force: true });
});

type Res = { status: number; headers: Record<string, string | string[] | undefined>; body: string };
function call(method: string, path: string, headers: Record<string, string> = {}, body?: string | Buffer): Promise<Res> {
  return new Promise((done, fail) => {
    const req = request({ host: '127.0.0.1', port, method, path, headers: { host: `127.0.0.1:${port}`, ...(body === undefined ? {} : { 'content-length': String(Buffer.byteLength(body)) }), ...headers } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => done({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString() }));
    });
    req.on('error', fail);
    req.end(body);
  });
}
const page = () => ({ origin: `http://127.0.0.1:${port}`, 'x-plan-b': '1', 'content-type': 'application/json' });
const comment = JSON.stringify({ videoId: 'W1', at: { scene: 0, beat: 0 }, text: 'hello' });

test('an unknown Host is refused (DNS rebinding)', async () => {
  assert.equal((await call('GET', '/api/plans', { host: 'evil.example:4320' })).status, 403);
  assert.equal((await call('GET', '/api/plans')).status, 200);
});

test('every answer carries the safety headers', async () => {
  const res = await call('GET', '/api/plans');
  assert.match(String(res.headers['content-security-policy']), /frame-ancestors 'none'/);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['referrer-policy'], 'no-referrer');
});

test('a write needs this site as its Origin and the X-Plan-B header', async () => {
  const { origin: _o, ...noOrigin } = page();
  const { 'x-plan-b': _x, ...noHeader } = page();
  assert.equal((await call('POST', '/api/comments/demo/tour', noOrigin, comment)).status, 403);
  assert.equal((await call('POST', '/api/comments/demo/tour', noHeader, comment)).status, 403);
  assert.equal((await call('POST', '/api/comments/demo/tour', { ...page(), origin: 'http://evil.example' }, comment)).status, 403);
  assert.equal((await call('POST', '/api/comments/demo/tour', page(), comment)).status, 201);
});

test('a comment must name a real line of a real video', async () => {
  const bad = JSON.stringify({ videoId: 'W1', at: { scene: 99, beat: 0 }, text: 'x' });
  assert.equal((await call('POST', '/api/comments/demo/tour', page(), bad)).status, 400);
  assert.equal((await call('POST', '/api/comments/demo/tour', page(), JSON.stringify({ videoId: 'nope', at: { scene: 0, beat: 0 }, text: 'x' }))).status, 400);
});

test('media stays inside the plan: no traversal, no symlinks out, no SVG', async () => {
  assert.equal((await call('GET', '/media/demo/tour/home.jpg')).status, 200);
  assert.equal((await call('GET', '/media/demo/tour/..%2F..%2F..%2Foutside.png')).status, 404);
  assert.equal((await call('GET', '/media/demo/tour/../plan.json')).status, 404);
  assert.equal((await call('GET', '/media/demo/tour/link.png')).status, 404);
  assert.equal((await call('GET', '/media/demo/tour/logo.svg')).status, 404);
});

test('an uploaded image must be one by its bytes, never SVG', async () => {
  const headers = { ...page(), 'content-type': 'image/svg+xml' };
  assert.equal((await call('POST', '/api/comment-images/demo/tour', headers, '<svg/>')).status, 415);
  const fake = { ...page(), 'content-type': 'image/png' };
  assert.equal((await call('POST', '/api/comment-images/demo/tour', fake, '<svg/>')).status, 415);
});

test('the agent needs its token, comes from no browser, and deletes nothing', async () => {
  assert.equal((await call('GET', '/agent/plans')).status, 401);
  assert.equal((await call('GET', '/agent/plans', { authorization: 'Bearer wrong-token-wrong-token' })).status, 401);
  const auth = { authorization: `Bearer ${token}` };
  assert.equal((await call('GET', '/agent/plans', auth)).status, 200);
  assert.equal((await call('GET', '/agent/plans', { ...auth, origin: `http://127.0.0.1:${port}` })).status, 403);
  assert.equal((await call('DELETE', '/agent/tickets/1', auth)).status, 403);
});

test('deleting a plan needs its key repeated, and moves it to the trash', async () => {
  const wrong = await call('DELETE', '/api/plans/ejemplo/documento', page(), JSON.stringify({ confirm: 'demo/tour' }));
  assert.equal(wrong.status, 400);
  assert.match(wrong.body, /confirm/);
  const res = await call('DELETE', '/api/plans/ejemplo/documento', page(), JSON.stringify({ confirm: 'ejemplo/documento' }));
  assert.equal(res.status, 200, res.body);
  assert.match(JSON.parse(res.body).trash, /trash/);
  assert.equal((await call('GET', '/api/plans/ejemplo/documento')).status, 404);
});
