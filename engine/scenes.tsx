import React from 'react';
import { Easing, Img, interpolate } from 'remotion';
import type { Banner, HostDef, Scene, SvcDef, SvcState, Tone, TrackId, Unit, Video } from './types.ts';
import { usePlan } from './context.tsx';
import { C, FONT, MONO, TONE, WORK } from './theme.ts';

type Of<K extends Scene['kind']> = Extract<Scene, { kind: K }>;
export type SceneProps<K extends Scene['kind']> = {
  scene: Of<K>;
  video: Video;
  /** Current narration beat. */
  step: number;
  /** Frame inside the scene. */
  frame: number;
  /** Frame at which a step starts (clamped to the last beat). */
  at: (k: number) => number;
};

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

function rise(frame: number, start: number, dist = 18): React.CSSProperties {
  const p = interpolate(frame, [start, start + 14], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  return { opacity: p, transform: `translateY(${(1 - p) * dist}px)` };
}

const panel: React.CSSProperties = {
  background: C.panel,
  border: `2px solid ${C.border}`,
  borderRadius: 18,
};

// ───────────────────────────── shared bits ─────────────────────────────

const Chip: React.FC<{ unit: Unit; style?: React.CSSProperties; ghost?: boolean }> = ({ unit, style, ghost }) => {
  const [w, text] = unit.includes('|') ? unit.split('|') : ['', unit];
  const color = WORK[w] ?? '#94a3b8';
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
        padding: '6px 14px',
        borderRadius: 999,
        fontSize: 22,
        fontWeight: 600,
        whiteSpace: 'nowrap',
        color: ghost ? C.dim : C.text,
        background: ghost ? 'transparent' : `${color}26`,
        border: `2px ${ghost ? 'dashed' : 'solid'} ${color}${ghost ? '88' : ''}`,
        ...style,
      }}
    >
      {w ? (
        <span
          style={{
            width: 26,
            height: 26,
            borderRadius: 999,
            background: color,
            color: '#0b0f17',
            fontSize: 17,
            fontWeight: 800,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {w}
        </span>
      ) : null}
      {text}
    </span>
  );
};

const BannerView: React.FC<{ banner?: Banner; style?: React.CSSProperties }> = ({ banner, style }) => {
  if (!banner) return null;
  const color = TONE[banner.tone];
  return (
    <div
      style={{
        padding: '14px 26px',
        borderRadius: 14,
        fontSize: 28,
        fontWeight: 600,
        color,
        background: `${color}1c`,
        border: `2px solid ${color}77`,
        textAlign: 'center',
        ...style,
      }}
    >
      {banner.text}
    </div>
  );
};

export const PhaseMap: React.FC<{ on: string[]; outline?: string[]; compact?: boolean }> = ({ on, outline = [], compact }) => {
  const { tracks: TRACK, phases: PHASES } = usePlan();
  const tracks = (Object.keys(TRACK) as TrackId[]).filter((t) => t !== '0');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? 10 : 18 }}>
      {tracks.map((t) => {
        const color = TRACK[t].color;
        const rowOn = PHASES.some((p) => p.track === t && on.includes(p.id));
        return (
          <div key={t} style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div
              style={{
                width: compact ? 250 : 330,
                fontSize: compact ? 22 : 28,
                fontWeight: 700,
                color,
                opacity: rowOn ? 1 : 0.45,
              }}
            >
              {t} · {TRACK[t].name}
            </div>
            <div style={{ display: 'flex', gap: 10, flex: 1 }}>
              {PHASES.filter((p) => p.track === t).map((p) => {
                const isOn = on.includes(p.id);
                const isNeed = outline.includes(p.id);
                return (
                  <div
                    key={p.id}
                    style={{
                      flex: '1 1 0',
                      maxWidth: 270,
                      padding: compact ? '8px 12px' : '14px 16px',
                      borderRadius: 12,
                      border: `2px ${isNeed && !isOn ? 'dashed' : 'solid'} ${isOn || isNeed ? color : C.border}`,
                      background: isOn ? color : C.panel,
                      color: isOn ? '#0b0f17' : C.text,
                      opacity: isOn || isNeed ? 1 : 0.4,
                      lineHeight: 1.15,
                    }}
                  >
                    <div style={{ fontSize: compact ? 20 : 26, fontWeight: 800 }}>{p.id}</div>
                    <div style={{ fontSize: compact ? 16 : 20, fontWeight: 600 }}>{p.short}</div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};

// ───────────────────────────── title ─────────────────────────────

export const TitleScene: React.FC<SceneProps<'title'>> = ({ video, frame }) => {
  const { tracks: TRACK, phases: PHASES, words } = usePlan();
  const track = TRACK[video.track];
  const needs = video.needs ?? [];
  const pill = (text: string, color: string): React.ReactNode => (
    <span
      style={{
        padding: '8px 20px',
        borderRadius: 999,
        border: `2px solid ${color}`,
        color,
        fontSize: 26,
        fontWeight: 700,
      }}
    >
      {text}
    </span>
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', justifyContent: 'space-between' }}>
      <div style={{ display: 'flex', gap: 48, alignItems: 'center', ...rise(frame, 2) }}>
        <div style={{ fontSize: 210, fontWeight: 800, color: track.color, lineHeight: 1, letterSpacing: -6 }}>
          {video.track === '0' ? '∑' : (video.code ?? video.id)}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ fontSize: 68, fontWeight: 800, lineHeight: 1.05 }}>{video.title}</div>
          <div style={{ fontSize: 34, color: C.dim, lineHeight: 1.25, maxWidth: 1250 }}>{video.tagline}</div>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 8 }}>
            {video.track !== '0' ? pill(words.track(video.track, track.name), track.color) : null}
            {video.track !== '0' ? pill(needs.length ? words.needs(needs.join(', ')) : words.needsNone, C.text) : null}
            {video.when ? pill(words.when(video.when), C.warn) : null}
          </div>
        </div>
      </div>
      <div style={{ ...panel, padding: '22px 28px', ...rise(frame, 14) }}>
        <PhaseMap compact on={video.track === '0' ? PHASES.map((p) => p.id) : [video.id]} outline={needs} />
      </div>
    </div>
  );
};

// ───────────────────────────── map ─────────────────────────────

export const MapScene: React.FC<SceneProps<'map'>> = ({ scene, step, frame }) => {
  const on = scene.steps[Math.min(step, scene.steps.length - 1)].on;
  return (
    <div style={{ ...panel, padding: '34px 36px', ...rise(frame, 2) }}>
      <PhaseMap on={on} />
    </div>
  );
};

// ───────────────────────────── bullets ─────────────────────────────

export const BulletsScene: React.FC<SceneProps<'bullets'>> = ({ scene, video, frame, at }) => {
  const color = usePlan().tracks[video.track].color;
  const dense = scene.items.length > 4;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: dense ? 18 : 26 }}>
      {scene.items.map((item, i) => (
        <div
          key={i}
          style={{
            ...panel,
            display: 'flex',
            gap: 26,
            alignItems: 'center',
            padding: dense ? '16px 28px' : '22px 30px',
            ...rise(frame, at(item.at ?? i)),
          }}
        >
          <div
            style={{
              flex: '0 0 auto',
              width: 54,
              height: 54,
              borderRadius: 999,
              background: color,
              color: '#0b0f17',
              fontSize: 30,
              fontWeight: 800,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {i + 1}
          </div>
          <div>
            <div style={{ fontSize: dense ? 32 : 36, fontWeight: 700, lineHeight: 1.2 }}>{item.t}</div>
            {item.s ? <div style={{ fontSize: dense ? 24 : 27, color: C.dim, marginTop: 4, lineHeight: 1.25 }}>{item.s}</div> : null}
          </div>
        </div>
      ))}
    </div>
  );
};

// ───────────────────────────── machines ─────────────────────────────

function svcOf(def: SvcDef, SERVICES: Record<string, { label: string; cap?: string }>): { id: string; label: string; cap?: string } {
  if (typeof def !== 'string') return def;
  const base = SERVICES[def.split('@')[0]];
  return { id: def, label: base?.label ?? def, cap: base?.cap };
}

const STATE_COLOR: Record<string, string> = { down: C.bad, off: C.dim, paused: C.warn, hot: C.bad };

export const MachinesScene: React.FC<SceneProps<'machines'>> = ({ scene, step, frame, at }) => {
  const { hosts: HOSTS, services: SERVICES, words } = usePlan();
  const hosts = scene.hosts ?? HOSTS;
  const idx = Math.min(step, scene.steps.length - 1);
  const cur = scene.steps[idx];
  const prev = idx > 0 ? scene.steps[idx - 1] : undefined;
  const start = at(idx);
  const isNew = (svcId: string, slot: 'run' | 'queue', unit: Unit) => !prev?.svc?.[svcId]?.[slot]?.includes(unit);

  const row = (label: string, svcId: string, slot: 'run' | 'queue', st: SvcState) => {
    const units = st[slot] ?? [];
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 44 }}>
        <div style={{ flex: '0 0 96px', fontSize: 18, color: C.dim, textTransform: 'uppercase', letterSpacing: 1 }}>{label}</div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          {units.map((u) => (
            <Chip key={u} unit={u} ghost={slot === 'queue'} style={isNew(svcId, slot, u) ? rise(frame, start + 4, 10) : undefined} />
          ))}
          {slot === 'queue' && st.note ? (
            <span style={{ fontSize: 21, color: C.warn, fontStyle: 'italic' }}>{st.note}</span>
          ) : null}
          {units.length === 0 && !(slot === 'queue' && st.note) ? <span style={{ fontSize: 21, color: '#4a566b' }}>—</span> : null}
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, height: '100%' }}>
      <div style={{ display: 'flex', gap: 26, flex: 1, minHeight: 0 }}>
        {hosts.map((h) => {
          const gpu = cur.gpu?.[h.id];
          return (
            <div key={h.id} style={{ ...panel, flex: '1 1 0', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
                <div style={{ fontSize: 34, fontWeight: 800 }}>{h.label}</div>
                {h.sub ? <div style={{ fontSize: 24, color: C.dim }}>{h.sub}</div> : null}
              </div>
              {h.svcs.map((def) => {
                const s = svcOf(def, SERVICES);
                const st = cur.svc?.[s.id] ?? {};
                const busy = (st.run?.length ?? 0) > 0;
                const pill = st.state
                  ? { text: words.state[st.state], color: STATE_COLOR[st.state] }
                  : busy
                    ? { text: words.state.busy, color: C.info }
                    : { text: words.state.free, color: C.ok };
                const bad = st.state === 'hot' || st.state === 'down';
                const shake = st.state === 'hot' ? Math.sin(frame / 1.6) * 2.5 : 0;
                return (
                  <div
                    key={s.id}
                    style={{
                      background: C.panel2,
                      border: `2px solid ${bad ? C.bad : busy ? `${C.info}99` : C.border}`,
                      borderRadius: 14,
                      padding: '12px 18px',
                      display: 'flex',
                      gap: 18,
                      alignItems: 'center',
                      opacity: st.state === 'off' ? 0.45 : 1,
                      transform: `translateX(${shake}px)`,
                    }}
                  >
                    <div style={{ flex: '0 0 215px' }}>
                      <div style={{ fontSize: 28, fontWeight: 700 }}>{s.label}</div>
                      {s.cap ? <div style={{ fontSize: 19, color: C.dim }}>{s.cap}</div> : null}
                      <div style={{ marginTop: 6, fontSize: 19, fontWeight: 700, color: pill.color }}>● {pill.text}</div>
                    </div>
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {row('en curso', s.id, 'run', st)}
                      {row('en fila', s.id, 'queue', st)}
                    </div>
                  </div>
                );
              })}
              {gpu ? (
                <div
                  style={{
                    marginTop: 'auto',
                    padding: '10px 18px',
                    borderRadius: 12,
                    fontSize: 24,
                    fontWeight: 700,
                    color: TONE[gpu.tone ?? 'info'],
                    border: `2px dashed ${TONE[gpu.tone ?? 'info']}99`,
                  }}
                >
                  {words.gpu}: {gpu.t}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <div style={{ minHeight: 66 }}>
        <BannerView banner={cur.banner} style={cur.banner && cur.banner !== prev?.banner ? rise(frame, start + 6, 10) : undefined} />
      </div>
    </div>
  );
};

// ───────────────────────────── gantt ─────────────────────────────

export const GanttScene: React.FC<SceneProps<'gantt'>> = ({ scene, frame, at }) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      {scene.panels.map((p, pi) => {
        const start = at(pi);
        const wipe = interpolate(frame, [start + 6, start + 60], [0, 100], clamp);
        const color = TONE[p.tone];
        return (
          <div key={pi} style={{ ...panel, padding: '18px 24px', borderColor: `${color}66`, ...rise(frame, start) }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12 }}>
              <div style={{ fontSize: 30, fontWeight: 800, color }}>{p.label}</div>
              {p.note ? (
                <div style={{ fontSize: 25, color, opacity: interpolate(frame, [start + 50, start + 64], [0, 1], clamp) }}>{p.note}</div>
              ) : null}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {p.rows.map((r, ri) => (
                <div key={ri} style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <div style={{ flex: '0 0 250px', fontSize: 24, fontWeight: 600, color: C.dim }}>{r.label}</div>
                  <div
                    style={{
                      position: 'relative',
                      flex: 1,
                      height: 66,
                      background: '#0e131d',
                      borderRadius: 10,
                      clipPath: `inset(0 ${100 - wipe}% 0 0)`,
                    }}
                  >
                    {r.bars.map((b, bi) => {
                      const col = b.kind === 'bad' ? C.bad : b.kind === 'load' ? C.warn : (WORK[b.w ?? ''] ?? '#94a3b8');
                      const hollow = b.kind === 'wait' || b.kind === 'load';
                      return (
                        <div
                          key={bi}
                          style={{
                            position: 'absolute',
                            left: `${(b.a / scene.total) * 100}%`,
                            width: `calc(${((b.b - b.a) / scene.total) * 100}% - 4px)`,
                            top: 5,
                            bottom: 5,
                            borderRadius: 8,
                            border: `2px ${hollow ? 'dashed' : 'solid'} ${col}`,
                            background: hollow ? 'transparent' : `${col}${b.kind === 'bad' ? '44' : '38'}`,
                            color: hollow ? col : C.text,
                            fontSize: 24,
                            fontWeight: 600,
                            fontStyle: hollow ? 'italic' : 'normal',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            overflow: 'hidden',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {b.t}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
};

// ───────────────────────────── terminal ─────────────────────────────

export const TerminalScene: React.FC<SceneProps<'terminal'>> = ({ scene, frame, at }) => {
  const color = (c?: Tone | 'hi') => (c === 'hi' ? C.text : c ? TONE[c] : '#c5cedc');
  return (
    <div style={{ ...panel, background: '#090c12', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 20px', background: C.panel, borderBottom: `2px solid ${C.border}` }}>
        {['#f87171', '#fbbf24', '#4ade80'].map((c) => (
          <span key={c} style={{ width: 16, height: 16, borderRadius: 999, background: c }} />
        ))}
        <span style={{ marginLeft: 14, fontSize: 22, color: C.dim, fontFamily: MONO }}>{scene.header ?? 'terminal'}</span>
      </div>
      <div style={{ padding: '22px 30px', fontFamily: MONO, fontSize: 26, lineHeight: 1.5, minHeight: 300 }}>
        {scene.lines.map((l, i) => (
          <div
            key={i}
            style={{
              color: color(l.c),
              fontWeight: l.c === 'hi' ? 700 : 400,
              whiteSpace: 'pre',
              minHeight: 39,
              opacity: interpolate(frame, [at(l.at ?? 0) + i * 2, at(l.at ?? 0) + i * 2 + 8], [0, 1], clamp),
            }}
          >
            {l.t}
          </div>
        ))}
      </div>
    </div>
  );
};

// ───────────────────────────── table ─────────────────────────────

function parseCell(raw: string): { at: number; tone?: Tone; text: string } {
  let text = raw;
  let cellAt = -1;
  const m = /^@(\d+):/.exec(text);
  if (m) {
    cellAt = Number(m[1]);
    text = text.slice(m[0].length);
  }
  const t = /^(ok|bad|warn|info|dim):/.exec(text);
  if (t) return { at: cellAt, tone: t[1] as Tone, text: text.slice(t[0].length) };
  return { at: cellAt, text };
}

export const TableScene: React.FC<SceneProps<'table'>> = ({ scene, frame, at }) => {
  const grid = scene.widths ?? scene.cols.map(() => '1fr').join(' ');
  const dense = scene.rows.length > 5;
  const cellStyle: React.CSSProperties = { padding: dense ? '15px 22px' : '22px 26px', fontSize: dense ? 27 : 31, lineHeight: 1.25 };
  return (
    <div style={{ ...panel, overflow: 'hidden' }}>
      <div style={{ display: 'grid', gridTemplateColumns: grid, background: C.panel2, borderBottom: `2px solid ${C.border}` }}>
        {scene.cols.map((c) => (
          <div key={c} style={{ ...cellStyle, fontSize: 21, color: C.dim, textTransform: 'uppercase', letterSpacing: 1.5, fontWeight: 700 }}>
            {c}
          </div>
        ))}
      </div>
      {scene.rows.map((r, ri) => (
        <div
          key={ri}
          style={{
            display: 'grid',
            gridTemplateColumns: grid,
            borderBottom: ri < scene.rows.length - 1 ? `1px solid ${C.border}` : undefined,
            ...rise(frame, at(r.at ?? 0) + ri * 3, 8),
          }}
        >
          {r.cells.map((raw, ci) => {
            const cell = parseCell(raw);
            return (
              <div
                key={ci}
                style={{
                  ...cellStyle,
                  fontWeight: ci === 0 || cell.tone ? 700 : 400,
                  color: cell.tone ? TONE[cell.tone] : C.text,
                  opacity: cell.at >= 0 ? interpolate(frame, [at(cell.at) + ri * 3, at(cell.at) + ri * 3 + 12], [0, 1], clamp) : 1,
                }}
              >
                {cell.text}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
};

// ───────────────────────────── flow ─────────────────────────────

const FLOW_W = 1760;
const NODE_W = 340;
const NODE_H = 116;

export const FlowScene: React.FC<SceneProps<'flow'>> = ({ scene, step, frame, at }) => {
  const cur = scene.steps?.[Math.min(step, scene.steps.length - 1)];
  const H = scene.steps?.some((s) => s.banner) ? 560 : 640;
  const pos = (n: { col: number; row: number }) => ({
    x: ((n.col + 0.5) * FLOW_W) / scene.cols,
    y: ((n.row + 0.5) * H) / scene.rows,
  });
  const byId = new Map(scene.nodes.map((n) => [n.id, n]));
  const shown = (id: string) => step >= (byId.get(id)?.at ?? 0);
  const lit = (id: string) => !cur || cur.on.includes(id);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ position: 'relative', width: FLOW_W, height: H }}>
        <svg width={FLOW_W} height={H} style={{ position: 'absolute', inset: 0 }}>
          <defs>
            {['on', 'off'].map((k) => (
              <marker key={k} id={`arrow-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill={k === 'on' ? C.text : '#3b475c'} />
              </marker>
            ))}
          </defs>
          {scene.edges.map((e, i) => {
            const a = byId.get(e.from);
            const b = byId.get(e.to);
            if (!a || !b || !shown(e.from) || !shown(e.to)) return null;
            const pa = pos(a);
            const pb = pos(b);
            const dx = pb.x - pa.x;
            const dy = pb.y - pa.y;
            // Clip the segment at both boxes so the arrow head sits on the border.
            const t = Math.min(dx === 0 ? Infinity : (NODE_W / 2 + 10) / Math.abs(dx), dy === 0 ? Infinity : (NODE_H / 2 + 10) / Math.abs(dy));
            const x1 = pa.x + dx * t;
            const y1 = pa.y + dy * t;
            const x2 = pb.x - dx * t;
            const y2 = pb.y - dy * t;
            const on = lit(e.from) && lit(e.to);
            const appear = interpolate(frame, [at(Math.max(a.at ?? 0, b.at ?? 0)) + 8, at(Math.max(a.at ?? 0, b.at ?? 0)) + 20], [0, 1], clamp);
            const travel = ((frame + i * 11) % 50) / 50;
            return (
              <g key={i} opacity={appear}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={on ? C.text : '#3b475c'}
                  strokeWidth={on ? 4 : 3}
                  strokeDasharray={e.dashed ? '10 10' : undefined}
                  markerEnd={`url(#arrow-${on ? 'on' : 'off'})`}
                />
                {on ? <circle cx={x1 + (x2 - x1) * travel} cy={y1 + (y2 - y1) * travel} r={7} fill={C.warn} /> : null}
                {e.label ? (
                  <text
                    x={(x1 + x2) / 2}
                    y={(y1 + y2) / 2 - 14}
                    textAnchor="middle"
                    fill={on ? C.warn : '#5b6880'}
                    fontSize={22}
                    fontWeight={600}
                    fontFamily={FONT}
                    stroke={C.bg}
                    strokeWidth={6}
                    paintOrder="stroke"
                  >
                    {e.label}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
        {scene.nodes.map((n) => {
          const p = pos(n);
          const color = n.tone ? TONE[n.tone] : C.info;
          const on = lit(n.id);
          return (
            <div
              key={n.id}
              style={{
                position: 'absolute',
                left: p.x - NODE_W / 2,
                top: p.y - NODE_H / 2,
                width: NODE_W,
                height: NODE_H,
                boxSizing: 'border-box',
                borderRadius: 16,
                background: on ? C.panel2 : C.panel,
                border: `3px solid ${on ? color : C.border}`,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                padding: '0 14px',
                ...rise(frame, at(n.at ?? 0), 12),
                ...(on ? {} : { filter: 'saturate(0.3)' }),
              }}
            >
              <div style={{ fontSize: 27, fontWeight: 700, lineHeight: 1.15, color: on ? C.text : C.dim }}>{n.label}</div>
              {n.sub ? <div style={{ fontSize: 20, color: C.dim, marginTop: 4, lineHeight: 1.15 }}>{n.sub}</div> : null}
            </div>
          );
        })}
      </div>
      <BannerView banner={cur?.banner} />
    </div>
  );
};

// ───────────────────────────── cards ─────────────────────────────

export const CardsScene: React.FC<SceneProps<'cards'>> = ({ scene, frame, at }) => {
  const n = scene.cards.length;
  const cols = n === 4 ? 2 : Math.min(n, 3);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 26 }}>
      {scene.cards.map((c, i) => {
        const color = TONE[c.tone ?? 'info'];
        return (
          <div
            key={i}
            style={{
              ...panel,
              borderColor: `${color}77`,
              padding: n === 4 ? '24px 30px' : '30px 32px',
              minHeight: n === 4 ? 190 : 300,
              ...rise(frame, at(Math.min(i, 99))),
            }}
          >
            <div style={{ fontSize: 24, fontWeight: 800, color, textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 14 }}>{c.h}</div>
            <div style={{ fontSize: n === 4 ? 31 : 34, lineHeight: 1.3, fontWeight: 600 }}>{c.t}</div>
          </div>
        );
      })}
    </div>
  );
};

// Body height left under a scene title (1080 - top bar - caption - title - padding).
const IMAGES_H = 690;

export const ImagesScene: React.FC<SceneProps<'images'>> = ({ scene, frame, at }) => {
  const { media } = usePlan();
  const n = scene.items.length;
  const cols = scene.cols ?? Math.min(n, 3);
  const rows = Math.ceil(n / cols);
  const gap = 22;
  const capH = 62;
  const imgH = Math.floor((IMAGES_H - (rows - 1) * gap) / rows) - capH;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap, alignItems: 'center' }}>
      {scene.items.map((it, i) => {
        const color = TONE[it.tone ?? 'dim'];
        return (
          <div
            key={i}
            style={{
              ...panel,
              borderColor: it.tone ? `${color}aa` : C.border,
              padding: 10,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              ...rise(frame, at(it.at ?? 0)),
            }}
          >
            <div style={{ position: 'relative', maxHeight: imgH, width: '100%', display: 'flex', justifyContent: 'center' }}>
              <Img src={media(it.src)} style={{ width: '100%', height: 'auto', maxHeight: imgH, objectFit: 'contain', borderRadius: 8 }} />
              {it.badge ? (
                <span
                  style={{
                    position: 'absolute',
                    top: 8,
                    left: 8,
                    padding: '3px 12px',
                    borderRadius: 999,
                    fontSize: 20,
                    fontWeight: 800,
                    background: color,
                    color: '#0b0f17',
                  }}
                >
                  {it.badge}
                </span>
              ) : null}
            </div>
            <div style={{ height: capH - 10, display: 'flex', alignItems: 'center', fontSize: 23, lineHeight: 1.2, fontWeight: 600, color: it.tone ? color : C.text, textAlign: 'center' }}>
              {it.cap}
            </div>
          </div>
        );
      })}
    </div>
  );
};
