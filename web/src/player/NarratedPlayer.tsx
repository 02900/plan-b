/**
 * A plan's video, played live: the Remotion composition of engine/PlanVideo.tsx in
 * @remotion/player, narrated by the browser's voice (narrator.ts). Below the picture: the line
 * being said, a step back and forward by line, the speed, and the voice.
 */
import { Player, type PlayerRef } from "@remotion/player";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { PlanVideo } from "../../../engine/PlanVideo.tsx";
import { compileRules, speechOf } from "../../../engine/speech.ts";
import { FPS, HEIGHT, WIDTH, planVideo } from "../../../engine/timing.ts";
import type { PlanDef } from "../../../engine/types.ts";
import type { BeatAnchor } from "../api";
import { t } from "../i18n";
import { Button } from "../ui/Button";
import { Narrator, beatsOf, onVoices, voicesFor } from "./narrator";

const RATE_KEY = "plan-b:rate";
const VOICE_KEY = (lang: string) => `plan-b:voice:${lang.toLowerCase().split("-")[0]}`;
const RATES = [0.75, 1, 1.25, 1.5];

/** What the comments need from the player. */
export type PlayerHandle = {
  /** The beat on screen. */
  at: () => BeatAnchor | null;
  pause: () => void;
  /** Moves to a beat and shows the player. */
  seekTo: (at: BeatAnchor) => void;
};

export function NarratedPlayer({
  plan,
  videoId,
  mediaBase,
  autoPlay,
  onEnded,
  handle,
}: {
  plan: PlanDef;
  videoId: string;
  mediaBase: string;
  autoPlay?: boolean;
  onEnded?: () => void;
  handle?: Ref<PlayerHandle>;
}) {
  const video = plan.videos?.find((v) => v.id === videoId);
  const lang = plan.lang ?? "en-US";
  const timing = useMemo(() => (video ? planVideo(video) : null), [video]);
  const beats = useMemo(() => {
    if (!video || !timing) return [];
    const rules = compileRules(plan.speech);
    return beatsOf(timing, video.scenes.map((s) => s.say.map((b) => speechOf(b, lang, rules))));
  }, [video, timing, plan.speech, lang]);
  const inputProps = useMemo(() => ({ plan, videoId, mediaBase }), [plan, videoId, mediaBase]);

  const player = useRef<PlayerRef>(null);
  const box = useRef<HTMLDivElement>(null);
  const narrator = useRef<Narrator | null>(null);
  const [rate, setRate] = useState(() => {
    const saved = Number(localStorage.getItem(RATE_KEY));
    return RATES.includes(saved) ? saved : 1;
  });
  const [voice, setVoice] = useState<string | null>(() => localStorage.getItem(VOICE_KEY(lang)));
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [beat, setBeat] = useState(0);
  const rateRef = useRef(rate);
  rateRef.current = rate;
  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  const endedRef = useRef(onEnded);
  endedRef.current = onEnded;

  useEffect(() => onVoices(() => setVoices(voicesFor(lang))), [lang]);

  useEffect(() => {
    const p = player.current;
    if (!p || !beats.length) return;
    const n = new Narrator(p, beats, { lang, voice: () => voiceRef.current, rate: () => rateRef.current, onBeat: setBeat });
    narrator.current = n;
    const ended = () => endedRef.current?.();
    p.addEventListener("ended", ended);
    if (autoPlay) p.play();
    return () => {
      p.removeEventListener("ended", ended);
      n.destroy();
      narrator.current = null;
    };
    // autoPlay only counts when the video is mounted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beats, lang]);

  const indexOf = (at: BeatAnchor) => beats.findIndex((b) => b.scene === at.scene && b.beat === at.beat);

  useImperativeHandle(
    handle,
    () => ({
      at: () => {
        const b = narrator.current?.current();
        return b ? { scene: b.scene, beat: b.beat } : null;
      },
      pause: () => player.current?.pause(),
      seekTo: (at) => {
        player.current?.pause();
        const i = indexOf(at);
        if (i >= 0) narrator.current?.seekToBeat(i);
        box.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [beats],
  );

  if (!video || !timing) return null;
  const step = (by: number) => narrator.current?.seekToBeat(beat + by);
  const shown = beats[beat];
  const selectClass = "rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground";

  return (
    <div ref={box}>
      <div className="overflow-hidden rounded-xl border border-border bg-black">
        <Player
          ref={player}
          component={PlanVideo}
          inputProps={inputProps}
          durationInFrames={Math.max(1, timing.total)}
          compositionWidth={WIDTH}
          compositionHeight={HEIGHT}
          fps={FPS}
          playbackRate={rate}
          controls
          clickToPlay
          doubleClickToFullscreen
          spaceKeyToPlayOrPause
          showVolumeControls={false}
          numberOfSharedAudioTags={0}
          initialFrame={Math.min(timing.total - 1, 40)}
          acknowledgeRemotionLicense
          style={{ width: "100%", aspectRatio: `${WIDTH} / ${HEIGHT}` }}
        />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <Button variant="ghost" size="sm" onClick={() => step(-1)} disabled={beat <= 0} aria-label={t.prevBeat} title={t.prevBeat}>
          <ChevronLeft className="size-4" />
        </Button>
        <span className="tabular-nums text-muted" data-testid="beat">
          {shown ? t.beatOf(shown.scene + 1, shown.beat + 1) : null}
        </span>
        <Button variant="ghost" size="sm" onClick={() => step(1)} disabled={beat >= beats.length - 1} aria-label={t.nextBeat} title={t.nextBeat}>
          <ChevronRight className="size-4" />
        </Button>
        <label className="ml-auto flex items-center gap-1.5 text-muted">
          {t.speed}
          <select
            className={selectClass}
            value={rate}
            onChange={(e) => {
              const r = Number(e.target.value);
              setRate(r);
              localStorage.setItem(RATE_KEY, String(r));
            }}
          >
            {RATES.map((r) => (
              <option key={r} value={r}>
                {r}×
              </option>
            ))}
          </select>
        </label>
        {voices.length ? (
          <label className="flex min-w-0 items-center gap-1.5 text-muted">
            {t.voice}
            <select
              className={`${selectClass} max-w-[14rem]`}
              value={voice ?? ""}
              onChange={(e) => {
                const v = e.target.value || null;
                setVoice(v);
                if (v) localStorage.setItem(VOICE_KEY(lang), v);
                else localStorage.removeItem(VOICE_KEY(lang));
              }}
            >
              <option value="">{t.voiceAuto}</option>
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      {voices.length ? null : <p className="mt-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-muted">{t.noVoices}</p>}
    </div>
  );
}
