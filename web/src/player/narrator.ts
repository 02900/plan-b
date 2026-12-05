/**
 * Narration with the browser's own voice (speechSynthesis), kept in step with a Remotion
 * player. The video's beats have estimated lengths (engine/timing.ts); the narrator speaks
 * each beat as the player enters it, and when the player reaches a beat's end while the voice
 * is still speaking, it pauses the player and starts it again when the voice is done. So the
 * voice never gets cut and the picture never runs ahead.
 *
 * - Pausing stops the voice. Playing again, or seeking, speaks the current beat from its start.
 * - The rate scales the voice and the player together (the player's own `playbackRate`).
 * - A `onend` that belongs to a cancelled utterance is ignored (a token per utterance), and a
 *   watchdog moves on when a voice never says it ended (some browsers drop it).
 * - With no voices at all (some Linux browsers), nothing is spoken and the player runs on
 *   the estimates; the captions are in the picture either way.
 */
import type { PlayerRef } from "@remotion/player";
import type { VideoPlan } from "../../../engine/timing.ts";

export type NarratedBeat = { scene: number; beat: number; start: number; end: number; speech: string };

/** Every beat of a video in order, with its frames in the whole video and what the voice says. */
export function beatsOf(timing: VideoPlan, speech: string[][]): NarratedBeat[] {
  return timing.scenes.flatMap((s, scene) =>
    s.beats.map((b, beat) => ({ scene, beat, start: s.start + b.from, end: s.start + b.from + b.frames, speech: speech[scene]?.[beat] ?? b.text })),
  );
}

/** The beat playing at a frame: the last one that started; -1 before the first. */
export function indexAt(beats: NarratedBeat[], frame: number): number {
  let index = -1;
  for (let i = 0; i < beats.length && beats[i].start <= frame; i++) index = i;
  return index;
}

const synth = (): SpeechSynthesis | null => (typeof speechSynthesis === "undefined" ? null : speechSynthesis);

/** The voices for a language (`es-ES` matches every `es-*`), best first: an exact match, then the default. */
export function voicesFor(lang: string): SpeechSynthesisVoice[] {
  const all = synth()?.getVoices() ?? [];
  const base = lang.toLowerCase().split("-")[0];
  const exact = lang.toLowerCase();
  return all
    .filter((v) => v.lang.toLowerCase().replace("_", "-").split("-")[0] === base)
    .sort((a, b) => Number(b.lang.toLowerCase().replace("_", "-") === exact) - Number(a.lang.toLowerCase().replace("_", "-") === exact) || Number(b.default) - Number(a.default) || Number(b.localService) - Number(a.localService));
}

/** Calls back once the browser lists its voices (they load late in Chrome); right away when it already has. */
export function onVoices(callback: () => void): () => void {
  const s = synth();
  if (!s) {
    callback();
    return () => undefined;
  }
  callback();
  s.addEventListener("voiceschanged", callback);
  // Some browsers never fire the event: look once more after a while.
  const timer = setTimeout(callback, 1500);
  return () => {
    s.removeEventListener("voiceschanged", callback);
    clearTimeout(timer);
  };
}

type Options = {
  lang: string;
  /** The voice the owner picked (its voiceURI), or null for the best for the language. */
  voice: () => string | null;
  rate: () => number;
  /** The beat on screen changed: for the page's beat label and the comment box. */
  onBeat?: (index: number) => void;
};

export class Narrator {
  private spoken = -1;
  private token = 0;
  private speaking = false;
  /** The player is paused by the narrator, waiting for the voice to finish. */
  private waiting = false;
  /** An event the narrator caused itself (its own pause, play or seek): ignored by its handlers. */
  private internal = false;
  private watchdog: ReturnType<typeof setTimeout> | undefined;
  private shown = -1;
  private readonly off: (() => void)[] = [];

  private readonly player: PlayerRef;
  private readonly beats: NarratedBeat[];
  private readonly options: Options;

  constructor(player: PlayerRef, beats: NarratedBeat[], options: Options) {
    this.player = player;
    this.beats = beats;
    this.options = options;
    const on = <E extends "frameupdate" | "play" | "pause" | "seeked" | "ended">(name: E, fn: Parameters<PlayerRef["addEventListener"]>[1]) => {
      player.addEventListener(name, fn as never);
      this.off.push(() => player.removeEventListener(name, fn as never));
    };
    on("frameupdate", (e) => this.frame((e.detail as { frame: number }).frame));
    on("play", () => this.played());
    on("pause", () => this.paused());
    on("seeked", (e) => this.seeked((e.detail as { frame: number }).frame));
    on("ended", () => this.stop());
  }

  /** The browser has a voice for this narration. */
  get voiced(): boolean {
    return voicesFor(this.options.lang).length > 0;
  }

  destroy(): void {
    this.stop();
    this.off.forEach((f) => f());
  }

  /** The beat on screen now. */
  current(): NarratedBeat | null {
    const i = indexAt(this.beats, this.player.getCurrentFrame());
    return this.beats[Math.max(0, i)] ?? null;
  }

  /** Moves to a beat's start, paused or playing as it was. */
  seekToBeat(index: number): void {
    const beat = this.beats[Math.min(Math.max(index, 0), this.beats.length - 1)];
    if (!beat) return;
    this.player.seekTo(beat.start);
  }

  private quietly(fn: () => void): void {
    this.internal = true;
    try {
      fn();
    } finally {
      this.internal = false;
    }
  }

  /** Stops the voice and forgets what it was saying. */
  private stop(): void {
    this.token++;
    this.speaking = false;
    this.waiting = false;
    this.spoken = -1;
    clearTimeout(this.watchdog);
    synth()?.cancel();
  }

  private speak(index: number): void {
    this.stop();
    this.spoken = index;
    const s = synth();
    const voice = voicesFor(this.options.lang);
    if (!s || !voice.length) return;
    const beat = this.beats[index];
    const chosen = voice.find((v) => v.voiceURI === this.options.voice()) ?? voice[0];
    let u: SpeechSynthesisUtterance;
    try {
      u = new SpeechSynthesisUtterance(beat.speech);
      u.lang = chosen.lang;
      u.voice = chosen;
      u.rate = this.options.rate();
    } catch {
      // A voice the browser will not take: this line goes unspoken, the video goes on.
      return;
    }
    const token = this.token;
    const done = () => {
      if (token !== this.token) return;
      this.speaking = false;
      clearTimeout(this.watchdog);
      if (this.waiting) {
        this.waiting = false;
        this.quietly(() => this.player.play());
      }
    };
    u.onend = done;
    u.onerror = done;
    this.speaking = true;
    // At most three times the estimate (and 4 s): a voice that never ends lets the video go on.
    const estimate = ((beat.end - beat.start) / 30) * 1000;
    this.watchdog = setTimeout(done, Math.max(4000, (3 * estimate) / u.rate));
    try {
      s.speak(u);
    } catch {
      done();
    }
  }

  /** Tells the page which beat is on screen, when it changed. */
  private show(frame: number): number {
    const index = indexAt(this.beats, frame);
    if (index !== this.shown) {
      this.shown = index;
      this.options.onBeat?.(Math.max(0, index));
    }
    return index;
  }

  private frame(frame: number): void {
    const index = this.show(frame);
    if (!this.player.isPlaying() || this.waiting) return;
    if (this.speaking && this.spoken >= 0) {
      // The picture reached the end of the beat being said: wait for the voice.
      const beat = this.beats[this.spoken];
      if (frame >= beat.end - 2 || index !== this.spoken) {
        this.waiting = true;
        this.quietly(() => {
          this.player.pause();
          if (frame >= beat.end) this.player.seekTo(beat.end - 1);
        });
        return;
      }
    }
    if (index >= 0 && index !== this.spoken) this.speak(index);
  }

  private played(): void {
    if (this.internal) return;
    // The owner pressed play: say the current beat from its start, with the picture there too.
    const index = indexAt(this.beats, this.player.getCurrentFrame());
    this.stop();
    if (index >= 0 && this.player.getCurrentFrame() > this.beats[index].start + 15) {
      this.quietly(() => this.player.seekTo(this.beats[index].start));
    }
  }

  private paused(): void {
    if (this.internal) return;
    this.stop();
  }

  private seeked(frame: number): void {
    // A seek while paused moves no frames: the beat shown changes here.
    this.show(frame);
    if (this.internal) return;
    this.stop();
  }
}
