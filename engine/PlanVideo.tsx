// A video as a Remotion composition, for @remotion/player: the scenes in sequence, each
// with the plan's top bar and the caption of the beat being said. The narration is not
// in the composition; the browser speaks it (web/src/player/narrator.ts).

import React, { useMemo } from 'react';
import { AbsoluteFill, Sequence, interpolate, useCurrentFrame } from 'remotion';
import type { PlanDef, Scene, Video } from './types.ts';
import { planVideo, type ScenePlan } from './timing.ts';
import { C, FONT } from './theme.ts';
import { PlanProvider, usePlan, viewOf } from './context.tsx';
import { BoardScene } from './board.tsx';
import { HexBoardScene } from './hexboard.tsx';
import {
  BulletsScene,
  CardsScene,
  ImagesScene,
  FlowScene,
  GanttScene,
  MachinesScene,
  MapScene,
  TableScene,
  TerminalScene,
  TitleScene,
  type SceneProps,
} from './scenes.tsx';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

function body(scene: Scene, common: Omit<SceneProps<'title'>, 'scene'>): React.ReactNode {
  switch (scene.kind) {
    case 'title':
      return <TitleScene {...common} scene={scene} />;
    case 'map':
      return <MapScene {...common} scene={scene} />;
    case 'bullets':
      return <BulletsScene {...common} scene={scene} />;
    case 'machines':
      return <MachinesScene {...common} scene={scene} />;
    case 'gantt':
      return <GanttScene {...common} scene={scene} />;
    case 'terminal':
      return <TerminalScene {...common} scene={scene} />;
    case 'table':
      return <TableScene {...common} scene={scene} />;
    case 'flow':
      return <FlowScene {...common} scene={scene} />;
    case 'cards':
      return <CardsScene {...common} scene={scene} />;
    case 'images':
      return <ImagesScene {...common} scene={scene} />;
    case 'board':
      return <BoardScene {...common} scene={scene} />;
    case 'hexboard':
      return <HexBoardScene {...common} scene={scene} />;
  }
}

const SceneView: React.FC<{ video: Video; scene: Scene; plan: ScenePlan; index: number; count: number; cover?: boolean }> = ({
  video,
  scene,
  plan,
  index,
  count,
  cover = false,
}) => {
  const frame = useCurrentFrame();
  const { tracks, overview, title, words } = usePlan();
  const track = tracks[video.track];
  let step = 0;
  plan.beats.forEach((b, i) => {
    if (frame >= b.from) step = i;
  });
  const at = (k: number) => plan.beats[Math.min(Math.max(k, 0), plan.beats.length - 1)].from;
  const beat = plan.beats[step];
  const fade = Math.min(
    interpolate(frame, [0, 10], [0, 1], clamp),
    interpolate(frame, [plan.frames - 8, plan.frames], [1, 0], clamp),
  );
  const captionIn = interpolate(frame, [beat.from, beat.from + 8], [0, 1], clamp);

  return (
    <AbsoluteFill style={{ background: `radial-gradient(1400px 800px at 15% 0%, #141c2c 0%, ${C.bg} 60%)`, color: C.text, fontFamily: FONT }}>
      {/* top bar */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 92,
          padding: '0 60px',
          display: 'flex',
          alignItems: 'center',
          gap: 20,
          borderBottom: `2px solid ${C.border}`,
        }}
      >
        <div style={{ padding: '6px 18px', borderRadius: 10, background: track.color, color: '#0b0f17', fontSize: 30, fontWeight: 800 }}>
          {video.track === '0' ? overview : (video.code ?? video.id)}
        </div>
        <div style={{ fontSize: 30, fontWeight: 700 }}>{video.title}</div>
        <div style={{ fontSize: 24, color: C.dim }}>{video.track === '0' ? '' : words.track(video.track, track.name)}</div>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 22, color: C.dim, marginRight: 10 }}>{title}</span>
          {Array.from({ length: count }, (_, i) => (
            <span
              key={i}
              style={{ width: i === index ? 34 : 14, height: 14, borderRadius: 999, background: i <= index ? track.color : C.border }}
            />
          ))}
        </div>
      </div>

      {/* body */}
      <div style={{ position: 'absolute', top: 92, left: 0, right: 0, bottom: 176, padding: '30px 80px 0', opacity: fade }}>
        {scene.title ? <div style={{ fontSize: 44, fontWeight: 800, marginBottom: 24 }}>{scene.title}</div> : null}
        <div style={{ height: scene.title ? 'calc(100% - 82px)' : '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          {body(scene, { video, step, frame, at })}
        </div>
      </div>

      {/* caption */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 176,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 150px',
          background: 'linear-gradient(to top, #05070b 30%, transparent)',
        }}
      >
        {cover ? null : (
          <div style={{ fontSize: 33, lineHeight: 1.3, textAlign: 'center', color: '#d5dceb', opacity: captionIn * fade, textWrap: 'balance' }}>
            {beat.who ? <span style={{ fontWeight: 800, color: beat.color ?? '#f2c14e' }}>{beat.who}: </span> : null}
            {beat.text}
          </div>
        )}
      </div>

    </AbsoluteFill>
  );
};

export type PlanVideoProps = {
  plan: PlanDef;
  videoId: string;
  /** The URL prefix of the plan's media/ (`/media/<project>/<plan>/`). */
  mediaBase: string;
  /** No captions: the still used as the player's poster. */
  cover?: boolean;
};

export const PlanVideo: React.FC<PlanVideoProps> = ({ plan, videoId, mediaBase, cover = false }) => {
  const view = useMemo(() => viewOf(plan, (src) => mediaBase + src.split('/').map(encodeURIComponent).join('/')), [plan, mediaBase]);
  const video = plan.videos?.find((v) => v.id === videoId);
  const timing = useMemo(() => (video ? planVideo(video) : null), [video]);
  if (!video || !timing) return <AbsoluteFill style={{ background: C.bg }} />;
  return (
    <PlanProvider value={view}>
      <AbsoluteFill style={{ background: C.bg }}>
        {timing.scenes.map((sp, si) => (
          <Sequence key={si} from={sp.start} durationInFrames={sp.frames}>
            <SceneView video={video} scene={video.scenes[si]} plan={sp} index={si} count={timing.scenes.length} cover={cover} />
          </Sequence>
        ))}
      </AbsoluteFill>
    </PlanProvider>
  );
};
