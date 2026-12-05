// The `hexboard` scene: the `board` scene on a board of hexes. The hexes point up and the
// rows run straight; a row shorter than the longest sits centred (half a hex in for each
// hex it lacks), unless the scene gives each row's `shift`. The pieces, the arrows, the
// motion between steps and the column beside the board are the `board` scene's
// (board.tsx), so the two read alike. Hexes are named as squares are there: the place in
// the row from the left (a, b, c…), then the row, 1 at the bottom.

import React, { useId } from 'react';
import type { BoardPiece } from './types.ts';
import type { SceneProps } from './scenes.tsx';
import { ArrowShape, BoardSide, Token, WALL_STRIPES, boardMotion } from './board.tsx';
import { C, TONE } from './theme.ts';

/** The most room the board takes: about the `board` scene's, a little wider. */
const BOX_W = 760;
const BOX_H = 680;
const SQRT3 = Math.sqrt(3);
/** Seven rows of 7, 6, 7, 6, 7, 6 and 7 hexes. */
const DEFAULT_ROWS = [7, 6, 7, 6, 7, 6, 7];

type Cell = { name: string; x: number; y: number };
type Layout = {
  /** A hex's radius (centre to corner) and width (side to side), in px. */
  r: number;
  w: number;
  width: number;
  height: number;
  cells: Cell[];
  at: (name: string) => Cell;
};

/** Where every hex of the board goes, scaled to fit BOX_W x BOX_H. Row 0 is the bottom one. */
function layout(rows: number[], shift?: number[]): Layout {
  if (!rows.length || rows.some((n) => !Number.isInteger(n) || n < 1 || n > 26)) {
    throw new Error(`hexboard: rows must be 1 to 26 hexes each, got [${rows.join(', ')}]`);
  }
  const longest = Math.max(...rows);
  const halves = rows.map((n, k) => shift?.[k] ?? longest - n);
  const span = Math.max(...rows.map((n, k) => halves[k] + 2 * n)) / 2; // in hex widths
  const n = rows.length;
  const r = Math.min(BOX_W / (span * SQRT3), BOX_H / ((n - 1) * 1.5 + 2));
  const w = SQRT3 * r;
  const cells: Cell[] = [];
  rows.forEach((len, row) => {
    for (let c = 0; c < len; c++) {
      cells.push({ name: `${String.fromCharCode(97 + c)}${row + 1}`, x: (halves[row] / 2 + c + 0.5) * w, y: r + (n - 1 - row) * 1.5 * r });
    }
  });
  const byName = new Map(cells.map((c) => [c.name, c]));
  return {
    r,
    w,
    width: span * w,
    height: ((n - 1) * 1.5 + 2) * r,
    cells,
    at: (name) => {
      const cell = byName.get(name);
      if (!cell) throw new Error(`hexboard: no hex "${name}" on a board of rows [${rows.join(', ')}]`);
      return cell;
    },
  };
}

/** The six corners of a hex pointing up, `r` from its centre. */
const corners = (x: number, y: number, r: number) =>
  [-90, -30, 30, 90, 150, 210]
    .map((deg) => {
      const a = (deg * Math.PI) / 180;
      return `${(x + r * Math.cos(a)).toFixed(2)},${(y + r * Math.sin(a)).toFixed(2)}`;
    })
    .join(' ');

/** The grey stripes of a wall, as an SVG pattern, the `board` scene's look. */
const WallPattern: React.FC<{ id: string }> = ({ id }) => (
  <pattern id={id} width={20} height={20} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <rect width={10} height={20} fill={WALL_STRIPES[0]} />
    <rect x={10} width={10} height={20} fill={WALL_STRIPES[1]} />
  </pattern>
);

const svgId = (raw: string) => raw.replace(/[^A-Za-z0-9_-]/g, '');

export const HexBoardScene: React.FC<SceneProps<'hexboard'>> = ({ scene, step, frame, at }) => {
  const ids = svgId(useId());
  const board = layout(scene.rows ?? DEFAULT_ROWS, scene.shift);
  const { r, w } = board;
  const piece = w * 0.88;
  const walls = new Set((scene.walls ?? []).map((name) => board.at(name).name));
  const { i, now, before, move, show, gone } = boardMotion(scene.steps, step, frame, at);

  const place = (p: BoardPiece) => {
    const to = board.at(p.at);
    const prev = before?.pieces.find((q) => q.id === p.id);
    if (!prev) return { x: to.x, y: to.y, opacity: i === 0 ? 1 : show, scale: i === 0 ? 1 : 0.7 + 0.3 * show };
    const from = board.at(prev.at);
    return { x: from.x + (to.x - from.x) * move, y: from.y + (to.y - from.y) * move, opacity: 1, scale: 1 };
  };
  const leaving = (before?.pieces ?? []).filter((p) => !now.pieces.some((q) => q.id === p.id));
  const occupied = new Set(now.pieces.map((p) => board.at(p.at).name));
  const marks = (now.marks ?? []).flatMap((mark, mi) =>
    (Array.isArray(mark.at) ? mark.at : [mark.at]).map((name) => ({ key: `${mi}-${name}`, cell: board.at(name), mark })),
  );

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 70, width: '100%' }}>
      <div style={{ position: 'relative', width: board.width, height: board.height, flexShrink: 0 }}>
        <svg width={board.width} height={board.height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
          <defs>
            <WallPattern id={`${ids}-wall`} />
          </defs>
          {board.cells.map((c) => (
            <polygon
              key={c.name}
              points={corners(c.x, c.y, r)}
              fill={walls.has(c.name) ? `url(#${ids}-wall)` : C.panel}
              stroke={C.border}
              strokeWidth={2}
            />
          ))}
          {marks.map(({ key, cell, mark }) => (
            <polygon
              key={key}
              points={corners(cell.x, cell.y, r * 0.84)}
              fill={`${TONE[mark.tone]}33`}
              stroke={TONE[mark.tone]}
              strokeWidth={3}
              strokeLinejoin="round"
              opacity={show}
            />
          ))}
        </svg>

        {/* A mark's words: in the middle of an empty hex, at the top of one with a piece. */}
        {marks.map(({ key, cell, mark }) =>
          mark.label ? (
            <div
              key={`label-${key}`}
              style={{
                position: 'absolute',
                left: cell.x - w * 0.44,
                width: w * 0.88,
                top: occupied.has(cell.name) ? cell.y - r * 0.98 : cell.y - r * 0.5,
                height: occupied.has(cell.name) ? r * 0.5 : r,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                color: TONE[mark.tone],
                fontSize: 17,
                fontWeight: 800,
                lineHeight: 1.05,
                hyphens: 'manual',
                opacity: show,
              }}
            >
              {mark.label}
            </div>
          ) : null,
        )}

        {leaving.map((p) => {
          const c = board.at(p.at);
          return (
            <div key={`out-${p.id}`} style={{ position: 'absolute', left: c.x, top: c.y, transform: `translate(-50%, -50%) scale(${0.6 + 0.4 * gone})`, opacity: gone }}>
              <Token piece={p} cell={piece} />
            </div>
          );
        })}

        {now.pieces.map((p) => {
          const at = place(p);
          return (
            <div key={p.id} style={{ position: 'absolute', left: at.x, top: at.y, transform: `translate(-50%, -50%) scale(${at.scale})`, opacity: at.opacity }}>
              <Token piece={p} cell={piece} />
            </div>
          );
        })}

        <svg width={board.width} height={board.height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
          {(now.arrows ?? []).map((arrow, k) => (
            <ArrowShape key={k} arrow={arrow} from={board.at(arrow.from)} to={board.at(arrow.to)} cell={w} opacity={show} />
          ))}
        </svg>
      </div>

      <BoardSide
        step={now}
        show={show}
        legend={scene.legend !== false}
        wall={
          walls.size ? (
            <svg width={46} height={50} viewBox="0 0 46 50">
              <defs>
                <WallPattern id={`${ids}-swatch`} />
              </defs>
              <polygon points={corners(23, 25, 24)} fill={`url(#${ids}-swatch)`} />
            </svg>
          ) : null
        }
      />
    </div>
  );
};
