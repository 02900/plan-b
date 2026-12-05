// Data model of a plan and its explainer videos. A video is a list of scenes; a scene is a
// visual of one kind plus its narration beats. Beat i is "step i" of the visual.

/** A track of the plan: '0' holds the overview videos, any other id is a line of phases. */
export type TrackId = string;
export type Tone = 'ok' | 'bad' | 'warn' | 'info' | 'dim';

/**
 * A narration beat: the caption, or the caption with what the voice says (`say`, when it must
 * differ) and who speaks (`who`, shown before the caption in `color`).
 */
export type Beat = string | { t: string; say?: string; who?: string; color?: string };

/** A unit of work drawn as a chip: "A|cap 12 · audio" (work letter | text) or plain text. */
export type Unit = string;

export type SvcDef = string | { id: string; label: string; cap?: string };
export type HostDef = { id: string; label: string; sub?: string; svcs: SvcDef[] };
export type SvcState = { run?: Unit[]; queue?: Unit[]; state?: 'down' | 'off' | 'hot' | 'paused'; note?: string };
export type Banner = { tone: Tone; text: string };
export type MachinesStep = {
  svc?: Record<string, SvcState>;
  gpu?: Record<string, { t: string; tone?: Tone }>;
  banner?: Banner;
};

export type Bar = { t: string; a: number; b: number; w?: string; kind?: 'wait' | 'bad' | 'load' };
export type GanttPanel = { label: string; tone: Tone; rows: { label: string; bars: Bar[] }[]; note?: string };

export type FlowNode = { id: string; label: string; sub?: string; col: number; row: number; at?: number; tone?: Tone };
export type FlowEdge = { from: string; to: string; label?: string; dashed?: boolean };

/**
 * A piece on a `board` scene. Squares are named like chess: the column letter from the
 * left, then the row, 1 at the bottom ("d1" is the middle of the bottom row of a 7x7).
 * On a `hexboard` scene a hex is named the same way: its place in its row from the left
 * (a, b, c…), then the row, 1 at the bottom ("d1" is the middle of a bottom row of 7, "a2"
 * the first hex of the row above, whatever its length).
 */
export type BoardPiece = {
  /** A piece with the same id in the next step slides to its new square. */
  id: string;
  at: string;
  side: 'a' | 'b';
  kind?: 'leader' | 'unit' | 'spell';
  /** Text on the piece, e.g. its attack and defense. A line break is allowed. */
  label?: string;
  hidden?: boolean;
  /** Guard stance: drawn sideways. */
  guard?: boolean;
};
export type BoardMark = { at: string | string[]; tone: Tone; label?: string };
export type BoardArrow = { from: string; to: string; tone?: Tone; dashed?: boolean };
/** The whole board at one narration beat: every piece is listed again. */
export type BoardStep = {
  pieces: BoardPiece[];
  marks?: BoardMark[];
  arrows?: BoardArrow[];
  banner?: Banner;
  /** Lines shown next to the board. */
  notes?: { t: string; s?: string; tone?: Tone }[];
};

type Base = { title?: string; say: Beat[] };
export type Scene = Base &
  (
    | { kind: 'title' }
    | { kind: 'map'; steps: { on: string[] }[] }
    | { kind: 'bullets'; items: { t: string; s?: string; at?: number }[] }
    | { kind: 'machines'; hosts?: HostDef[]; steps: MachinesStep[] }
    | { kind: 'gantt'; total: number; panels: GanttPanel[] }
    | { kind: 'terminal'; header?: string; lines: { t: string; c?: Tone | 'hi'; at?: number }[] }
    | { kind: 'table'; cols: string[]; widths?: string; rows: { cells: string[]; at?: number }[] }
    | {
        kind: 'flow';
        cols: number;
        rows: number;
        nodes: FlowNode[];
        edges: FlowEdge[];
        steps?: { on: string[]; banner?: Banner }[];
      }
    | { kind: 'cards'; cards: { h: string; t: string; tone?: Tone }[] }
    | { kind: 'board'; size?: number; walls?: string[]; legend?: boolean; steps: BoardStep[] }
    | {
        /**
         * A board of hexes, pointy side up, in straight rows: the `board` scene's pieces,
         * marks, arrows, banner, notes and legend, on hexes. Hexes are named as on `board`
         * (BoardPiece, above).
         */
        kind: 'hexboard';
        /**
         * The number of hexes in each row, from the bottom row up. Default: 7, 6, 7, 6, 7,
         * 6, 7 (46 hexes). A row shorter than the longest sits centred, half a hex in for each
         * hex it lacks, so a row of 6 between rows of 7 meshes with both.
         */
        rows?: number[];
        /**
         * How far each row sits in from the left edge, in half hexes, for a shape centring
         * does not give (rows of one length that alternate, say). Overrides `rows`' centring.
         */
        shift?: number[];
        walls?: string[];
        legend?: boolean;
        steps: BoardStep[];
      }
    | {
        kind: 'images';
        /** Columns of the grid (default: up to 3). */
        cols?: number;
        /** `src` is a path under the plan's media/; `at` is the beat that shows it. */
        items: { src: string; cap: string; tone?: Tone; badge?: string; at?: number }[];
      }
  );

export type Video = {
  id: string;
  /**
   * The short code on the video's badge (the top bar, a `title` scene, the playlist), for a video
   * whose id is too long to show there. Left out, the badge shows the id. The id stays the
   * video's name for everything else: its report and its comments.
   */
  code?: string;
  track: TrackId;
  title: string;
  tagline: string;
  needs?: string[];
  /** A phase built only on a trigger: the condition that makes it worth building. */
  when?: string;
  scenes: Scene[];
};

// ---- what a plan's plan.json holds ---------------------------------------------

/**
 * A respelling for the voice, applied to a caption to get the spoken text: a regular
 * expression's source, what replaces it (`$1` and so on work), and its flags (default `g`).
 */
export type SpeechRule = [pattern: string, replacement: string, flags?: string];

export type TrackDef = { color: string; name: string };
export type PhaseDef = { id: string; track: TrackId; short: string };

export type PlanDef = {
  /** The project the plan belongs to, as shown on the page. Default: the project folder's name. */
  project?: string;
  /** Shown in every video's top bar and on the page. */
  title: string;
  /** One line under the title on the home page. */
  summary?: string;
  /** The narration's language, a BCP 47 tag (`en-US`, `es-ES`). Default `en-US`. */
  lang?: string;
  /** Where the plan's documents live (a path or URL in the project's repo). */
  doc?: string;
  /** The badge of the overview videos (track '0'). Default `Plan`. */
  overview?: string;
  /** The plan's own terms, respelled for the voice. */
  speech?: SpeechRule[];
  /** Track '0' holds the overview videos; every other track is a line of phases. In order. */
  tracks?: Record<TrackId, TrackDef>;
  /** Every phase of the plan, for the map. */
  phases?: PhaseDef[];
  /** Services a `machines` scene can name by id. */
  services?: Record<string, { label: string; cap?: string }>;
  /** The machines a `machines` scene draws when it names none. */
  hosts?: HostDef[];
  videos?: Video[];
  /** Set once the plan is built (`plan-b status <project>/<plan> completed`). Absent means open. */
  status?: 'completed';
  /** The day it was completed, `YYYY-MM-DD`. */
  completedAt?: string;
  /** One line shown with the status: what came out of it, where it lives now. */
  note?: string;
};
