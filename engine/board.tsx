// The `board` scene: a square board with pieces, marked squares and arrows, one
// state per narration beat. A piece keeps its `id`
// from one step to the next, so it slides to its new square instead of jumping.
// The pieces, the arrows and the column beside the board are shared with the
// `hexboard` scene (hexboard.tsx).

import React from 'react';
import { Easing, interpolate } from 'remotion';
import type { BoardArrow, BoardPiece, BoardStep, Tone } from './types.ts';
import type { SceneProps } from './scenes.tsx';
import { C, MONO, TONE } from './theme.ts';
import { usePlan } from './context.tsx';

const BOARD = 664;
const SIDE: Record<BoardPiece['side'], string> = { a: '#38bdf8', b: '#fb7185' };
const SPELL = '#c084fc';
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const ease = { ...clamp, easing: Easing.out(Easing.cubic) };

/** "c4" -> column 2, row 3 (row 0 is the bottom). */
function square(at: string): { col: number; row: number } {
  return { col: at.charCodeAt(0) - 97, row: Number(at.slice(1)) - 1 };
}

/** A piece: a leader's disc, or a card upright (attack) or sideways (guard), `cell` px across. */
export const Token: React.FC<{ piece: BoardPiece; cell: number }> = ({ piece, cell }) => {
  const color = piece.kind === 'spell' && !piece.hidden ? SPELL : SIDE[piece.side];
  if (piece.kind === 'leader') {
    return (
      <div
        style={{
          width: cell * 0.76,
          height: cell * 0.76,
          borderRadius: 999,
          background: `${color}30`,
          border: `5px solid ${color}`,
          boxShadow: `0 0 0 4px ${C.bg}, 0 0 22px ${color}88`,
          color,
          fontSize: cell * 0.4,
          fontWeight: 800,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        ★
      </div>
    );
  }
  // A card: upright in attack stance, sideways in guard stance.
  const w = piece.guard ? 0.8 : 0.58;
  const h = piece.guard ? 0.56 : 0.8;
  return (
    <div
      style={{
        width: cell * w,
        height: cell * h,
        borderRadius: 10,
        background: piece.hidden ? '#0d121c' : `${color}2e`,
        border: `4px ${piece.hidden ? 'dashed' : 'solid'} ${SIDE[piece.side]}`,
        outline: piece.kind === 'spell' && !piece.hidden ? `3px solid ${SPELL}` : undefined,
        outlineOffset: -9,
        color: piece.hidden ? SIDE[piece.side] : C.text,
        fontFamily: MONO,
        fontSize: piece.hidden ? cell * 0.36 : cell * 0.215,
        fontWeight: 800,
        lineHeight: 1.05,
        textAlign: 'center',
        whiteSpace: 'pre',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {piece.hidden ? '?' : (piece.label ?? '')}
    </div>
  );
};

const Arrow: React.FC<{ arrow: BoardArrow; cell: number; size: number; opacity: number }> = ({ arrow, cell, size, opacity }) => {
  const a = square(arrow.from);
  const b = square(arrow.to);
  return (
    <ArrowShape
      arrow={arrow}
      from={{ x: (a.col + 0.5) * cell, y: (size - a.row - 0.5) * cell }}
      to={{ x: (b.col + 0.5) * cell, y: (size - b.row - 0.5) * cell }}
      cell={cell}
      opacity={opacity}
    />
  );
};

/** An arrow between two cells' centres (in px), from outside the origin's token to short of the target's centre. */
export const ArrowShape: React.FC<{ arrow: BoardArrow; from: { x: number; y: number }; to: { x: number; y: number }; cell: number; opacity: number }> = ({
  arrow,
  from,
  to,
  cell,
  opacity,
}) => {
  const { x: x1, y: y1 } = from;
  const { x: x2, y: y2 } = to;
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const color = TONE[arrow.tone ?? 'warn'];
  const head = 20;
  // Start outside the origin token and stop short of the target's centre.
  const sx = x1 + ux * cell * 0.4;
  const sy = y1 + uy * cell * 0.4;
  const ex = x2 - ux * cell * 0.34;
  const ey = y2 - uy * cell * 0.34;
  return (
    <g opacity={opacity}>
      <line x1={sx} y1={sy} x2={ex - ux * head * 0.6} y2={ey - uy * head * 0.6} stroke={color} strokeWidth={7} strokeLinecap="round" strokeDasharray={arrow.dashed ? '4 16' : undefined} />
      <polygon
        points={`${ex},${ey} ${ex - ux * head - uy * head * 0.6},${ey - uy * head + ux * head * 0.6} ${ex - ux * head + uy * head * 0.6},${ey - uy * head - ux * head * 0.6}`}
        fill={color}
      />
    </g>
  );
};

/** A wall: grey stripes, 10 px each, at 45 degrees. */
export const WALL_STRIPES = ['#39435a', '#252d3f'] as const;
const WALL = `repeating-linear-gradient(45deg, ${WALL_STRIPES[0]} 0 10px, ${WALL_STRIPES[1]} 10px 20px)`;

/**
 * Where a board scene is at a frame: the step shown (`i`, `now`, the one `before` it), how
 * far its pieces have slid (`move`), how far its new marks, arrows and pieces have come in
 * (`show`) and how far the pieces it dropped have gone (`gone`), each 0 to 1.
 */
export function boardMotion(steps: BoardStep[], step: number, frame: number, at: (k: number) => number) {
  const i = Math.min(step, steps.length - 1);
  const now: BoardStep = steps[i];
  const before: BoardStep | null = i > 0 ? steps[i - 1] : null;
  const start = at(i);
  const move = i === 0 ? 1 : interpolate(frame, [start, start + 18], [0, 1], ease);
  const show = interpolate(frame, [start + (i === 0 ? 0 : 6), start + (i === 0 ? 12 : 20)], [0, 1], clamp);
  const gone = i === 0 ? 0 : interpolate(frame, [start, start + 10], [1, 0], clamp);
  return { i, now, before, move, show, gone };
}

const LEGEND: { piece: BoardPiece; word: 'leader' | 'attack' | 'guard' | 'hidden' }[] = [
  { piece: { id: 'l', at: 'a1', side: 'a', kind: 'leader' }, word: 'leader' },
  { piece: { id: 'u', at: 'a1', side: 'a', label: '18\n12' }, word: 'attack' },
  { piece: { id: 'g', at: 'a1', side: 'a', label: '18 12', guard: true }, word: 'guard' },
  { piece: { id: 'h', at: 'a1', side: 'a', hidden: true }, word: 'hidden' },
];

/**
 * The column beside a board: the step's banner and notes, then the legend of the pieces
 * (and `wall`, a wall's swatch, when the board has walls) unless `legend` is false.
 */
export const BoardSide: React.FC<{ step: BoardStep; show: number; legend: boolean; wall: React.ReactNode }> = ({ step, show, legend, wall }) => {
  const { words } = usePlan();
  return (
  <div style={{ flex: 1, minWidth: 0, maxWidth: 760, display: 'flex', flexDirection: 'column', gap: 22 }}>
    {step.banner ? (
      <div
        style={{
          padding: '16px 26px',
          borderRadius: 14,
          fontSize: 30,
          fontWeight: 700,
          color: TONE[step.banner.tone],
          background: `${TONE[step.banner.tone]}1c`,
          border: `2px solid ${TONE[step.banner.tone]}77`,
          opacity: show,
        }}
      >
        {step.banner.text}
      </div>
    ) : null}

    {(step.notes ?? []).map((note, k) => (
      <div key={k} style={{ display: 'flex', gap: 16, alignItems: 'baseline', opacity: show }}>
        <span style={{ width: 14, height: 14, borderRadius: 999, background: TONE[note.tone ?? 'info' as Tone], flexShrink: 0, transform: 'translateY(-2px)' }} />
        <div>
          <div style={{ fontSize: 30, fontWeight: 700 }}>{note.t}</div>
          {note.s ? <div style={{ fontSize: 24, color: C.dim, marginTop: 4 }}>{note.s}</div> : null}
        </div>
      </div>
    ))}

    {!legend ? null : (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px 28px', marginTop: 18, paddingTop: 20, borderTop: `2px solid ${C.border}` }}>
        {LEGEND.map(({ piece, word }) => (
          <div key={piece.id} style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 22, color: C.dim }}>
            <div style={{ width: 62, height: 62, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Token piece={piece} cell={70} />
            </div>
            {words.legend[word]}
          </div>
        ))}
        {wall ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 22, color: C.dim }}>
            {wall}
            {words.legend.wall}
          </div>
        ) : null}
      </div>
    )}
  </div>
  );
};

export const BoardScene: React.FC<SceneProps<'board'>> = ({ scene, step, frame, at }) => {
  const size = scene.size ?? 7;
  const cell = BOARD / size;
  const walls = new Set(scene.walls ?? []);
  const { i, now, before, move, show, gone } = boardMotion(scene.steps, step, frame, at);

  const centre = (p: { col: number; row: number }) => ({ x: (p.col + 0.5) * cell, y: (size - p.row - 0.5) * cell });
  const place = (piece: BoardPiece) => {
    const to = centre(square(piece.at));
    const prev = before?.pieces.find((p) => p.id === piece.id);
    if (!prev) return { ...to, opacity: i === 0 ? 1 : show, scale: i === 0 ? 1 : 0.7 + 0.3 * show };
    const from = centre(square(prev.at));
    return { x: from.x + (to.x - from.x) * move, y: from.y + (to.y - from.y) * move, opacity: 1, scale: 1 };
  };
  const leaving = (before?.pieces ?? []).filter((p) => !now.pieces.some((q) => q.id === p.id));

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 70, width: '100%' }}>
      <div style={{ position: 'relative', width: BOARD, height: BOARD, flexShrink: 0, borderRadius: 14, overflow: 'hidden', border: `3px solid ${C.border}` }}>
        {Array.from({ length: size * size }, (_, k) => {
          const col = k % size;
          const row = size - 1 - Math.floor(k / size);
          const name = `${String.fromCharCode(97 + col)}${row + 1}`;
          const wall = walls.has(name);
          return (
            <div
              key={name}
              style={{
                position: 'absolute',
                left: col * cell,
                top: (size - 1 - row) * cell,
                width: cell,
                height: cell,
                boxSizing: 'border-box',
                border: `1px solid ${C.border}`,
                background: wall
                  ? WALL
                  : (col + row) % 2 === 0
                    ? C.panel
                    : C.panel2,
              }}
            />
          );
        })}

        {(now.marks ?? []).flatMap((mark, mi) =>
          (Array.isArray(mark.at) ? mark.at : [mark.at]).map((name) => {
            const p = square(name);
            const color = TONE[mark.tone];
            return (
              <div
                key={`${mi}-${name}`}
                style={{
                  position: 'absolute',
                  left: p.col * cell + 4,
                  top: (size - 1 - p.row) * cell + 4,
                  width: cell - 8,
                  height: cell - 8,
                  boxSizing: 'border-box',
                  borderRadius: 8,
                  background: `${color}33`,
                  border: `3px solid ${color}`,
                  opacity: show,
                  color,
                  fontSize: 18,
                  fontWeight: 800,
                  padding: '2px 6px',
                }}
              >
                {mark.label ?? ''}
              </div>
            );
          }),
        )}

        {leaving.map((piece) => {
          const c = centre(square(piece.at));
          return (
            <div key={`out-${piece.id}`} style={{ position: 'absolute', left: c.x, top: c.y, transform: `translate(-50%, -50%) scale(${0.6 + 0.4 * gone})`, opacity: gone }}>
              <Token piece={piece} cell={cell} />
            </div>
          );
        })}

        {now.pieces.map((piece) => {
          const p = place(piece);
          return (
            <div key={piece.id} style={{ position: 'absolute', left: p.x, top: p.y, transform: `translate(-50%, -50%) scale(${p.scale})`, opacity: p.opacity }}>
              <Token piece={piece} cell={cell} />
            </div>
          );
        })}

        <svg width={BOARD} height={BOARD} style={{ position: 'absolute', left: 0, top: 0 }}>
          {(now.arrows ?? []).map((arrow, k) => (
            <Arrow key={k} arrow={arrow} cell={cell} size={size} opacity={show} />
          ))}
        </svg>
      </div>

      <BoardSide
        step={now}
        show={show}
        legend={scene.legend !== false}
        wall={walls.size ? <div style={{ width: 46, height: 46, borderRadius: 6, background: WALL }} /> : null}
      />
    </div>
  );
};
