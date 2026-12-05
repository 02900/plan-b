// Frame plan of a video. The narration is spoken live by the browser, so how long a beat
// takes is not known in advance: each beat gets an estimate from its text, and the player
// waits for the voice when it runs longer (web/src/player/narrator.ts).

import type { Video } from './types.ts';
import { captionOf } from './speech.ts';

export const FPS = 30;
export const WIDTH = 1920;
export const HEIGHT = 1080;

const LEAD = 14; // frames before the first beat speaks
const TAIL = 14; // frames after the last one
const GAP = 0.45; // seconds of air after each beat
/** Characters a voice says per second at rate 1, about. */
const CHARS_PER_SECOND = 14;

export type BeatPlan = { from: number; frames: number; text: string; who?: string; color?: string };
export type ScenePlan = { start: number; frames: number; beats: BeatPlan[] };
export type VideoPlan = { scenes: ScenePlan[]; total: number };

/** Seconds a voice takes to say a caption, about. */
export const estimateSeconds = (text: string) => Math.max(2, text.length / CHARS_PER_SECOND);

export function planVideo(video: Video): VideoPlan {
  let cursor = 0;
  const scenes = video.scenes.map((scene) => {
    let local = LEAD;
    const beats = scene.say.map((b) => {
      const text = captionOf(b);
      const frames = Math.round((estimateSeconds(text) + GAP) * FPS);
      const beat: BeatPlan = { from: local, frames, text };
      if (typeof b !== 'string' && b.who) {
        beat.who = b.who;
        if (b.color) beat.color = b.color;
      }
      local += frames;
      return beat;
    });
    const plan: ScenePlan = { start: cursor, frames: local + TAIL, beats };
    cursor += plan.frames;
    return plan;
  });
  return { scenes, total: cursor };
}

/** Where a beat starts in the whole video, in frames. */
export const beatStart = (plan: VideoPlan, scene: number, beat: number) =>
  plan.scenes[scene].start + plan.scenes[scene].beats[beat].from;

/** The scene and beat playing at a frame of the whole video. */
export function beatAt(plan: VideoPlan, frame: number): { scene: number; beat: number } {
  let scene = 0;
  plan.scenes.forEach((s, i) => {
    if (frame >= s.start) scene = i;
  });
  const local = frame - plan.scenes[scene].start;
  let beat = 0;
  plan.scenes[scene].beats.forEach((b, i) => {
    if (local >= b.from) beat = i;
  });
  return { scene, beat };
}

/** Last frame of a scene with everything revealed, before its fade-out. */
export const revealedFrame = (scene: ScenePlan) => scene.start + scene.frames - 12;
