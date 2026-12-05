import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { validatePlan } from '../shared/validate.ts';
import { blocksOf, placedVideosOf, questionsOf } from '../shared/blocks.ts';
import { beatAt, beatStart, estimateSeconds, planVideo } from '../engine/timing.ts';
import { compileRules, speechOf } from '../engine/speech.ts';
import { isAnswered } from '../shared/threads.ts';

const example = (path: string) => JSON.parse(readFileSync(new URL(`../examples/plans/${path}`, import.meta.url), 'utf8'));

test('the examples are valid plans', () => {
  for (const key of ['demo/tour', 'ejemplo/documento']) {
    const { plan, errors } = validatePlan(example(`${key}/plan.json`));
    assert.deepEqual(errors, [], key);
    assert.ok(plan);
  }
});

test('the validator names what is wrong', () => {
  assert.deepEqual(validatePlan([]).errors, ['plan.json: not a JSON object']);
  const { plan, errors } = validatePlan({
    title: 'x',
    videos: [
      { id: 'a b', track: '0', title: 't', tagline: 't', scenes: [] },
      { id: 'v', track: '9', title: 't', tagline: 't', scenes: [{ kind: 'nope', say: ['x'] }] },
      { id: 'w', track: '0', title: 't', tagline: 't', scenes: [{ kind: 'images', say: ['x'], items: [{ src: '../secret.png', cap: '' }, { src: 'logo.svg', cap: '' }] }] },
    ],
    speech: [['(', 'x']],
  });
  assert.equal(plan, null);
  const all = errors.join('\n');
  assert.match(all, /id must be letters/);
  assert.match(all, /unknown track "9"/);
  assert.match(all, /kind must be one of/);
  assert.match(all, /image 1: src must be/);
  assert.match(all, /image 2: src must be/);
  assert.match(all, /speech\[0\]/);
});

test('timing: estimates, beat starts and the beat at a frame', () => {
  assert.equal(estimateSeconds('short'), 2);
  assert.equal(estimateSeconds('x'.repeat(140)), 10);
  const video = example('demo/tour/plan.json').videos[0];
  const plan = planVideo(video);
  assert.equal(plan.scenes.length, video.scenes.length);
  for (let s = 0; s < plan.scenes.length; s++) {
    for (let b = 0; b < plan.scenes[s].beats.length; b++) {
      assert.deepEqual(beatAt(plan, beatStart(plan, s, b)), { scene: s, beat: b });
    }
  }
  assert.equal(plan.total, plan.scenes.at(-1)!.start + plan.scenes.at(-1)!.frames);
});

test('speech: the plan respells its terms, and say wins over the caption', () => {
  const rules = compileRules([['\\bCLI\\b', 'C L I']]);
  assert.equal(speechOf('Use the CLI', 'en', rules), 'Use the C L I');
  assert.equal(speechOf({ t: 'shown', say: 'spoken' }, 'en', rules), 'spoken');
});

test('blocks, placed videos and questions of a document', () => {
  const md = '# Title\n\nA paragraph.\n\n[v](#video:tour)\n\n> [!QUESTION]\n> Which one?\n\n> [!QUESTION]\n> And this?\n\n**Answer:** this one.\n';
  const blocks = blocksOf(md);
  assert.ok(blocks.some((b) => b.kind === 'heading' && b.excerpt === 'Title'));
  assert.deepEqual(placedVideosOf(md).map((v) => v.id), ['tour']);
  const qs = questionsOf(md);
  assert.equal(qs.length, 2);
  assert.equal(qs[0].written, undefined);
  assert.equal(qs[1].written, true);
  assert.equal(isAnswered(qs[0], []), false);
  assert.equal(isAnswered(qs[0], [{ block: { kind: 'blockquote', section: 'Title', hash: qs[0].hash, excerpt: '' } }]), true);
});
