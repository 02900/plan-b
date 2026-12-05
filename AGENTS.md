# Plan B: guide for coding agents

Plan B shows plans as animated videos that the browser narrates, and as documents. Its
owner comments on them, and you answer. This file is the guide for any coding agent;
`CLAUDE.md` only imports it. [README.md](README.md) has the setup.

## Rules

- **A plan says what is true.** Before you narrate a statement, check it against the
  project's code or documents. If the project's documents are wrong, fix them first, then
  the plan.
- **No secrets and no private data in a plan.** A plan is spoken aloud and shown on a page.
- **Never print the agent token.** The CLI reads it from `<workspace>/data/agent-token`
  (or `PLAN_B_TOKEN`) and never shows it. Don't ask the owner for it either.
- **The agent deletes nothing.** Only the owner moves a plan to the trash, from its page.
  When a plan is built, mark it with `plan-b status <project>/<plan> completed --note "…"`.
- **Engine and plans stay apart.** `engine/`, `server/`, `shared/`, `cli/` and `web/` hold
  no plan data. Writing a plan changes only its folder under `<workspace>/plans/`.
- **Keep media small.** Use images of about 1600 px, as JPEG or WebP, and short clips.
- Code, comments and docs are in English. The page's texts are in `web/src/i18n.ts`, in
  English and Spanish: add every new text to both.

## What "done" means

- `pnpm typecheck`, `pnpm test` and `pnpm build` pass.
- A new or changed plan passes `pnpm plan-b check <project>/<plan>`.
- A change to the page was looked at in a browser, at phone width too.
- Say plainly what you did not verify. How a real system voice sounds can only be checked
  on the owner's machine.

## Writing a plan

`pnpm plan-b new <project>/<plan> [--title "…"] [--lang es-ES] [--doc]` creates the
folder. Keys are lowercase letters, digits and dashes.

### plan.json

```jsonc
{
  "title": "Caching the renders",          // required
  "project": "My App",                     // shown name; default: the folder's name
  "summary": "One line for the home page",
  "lang": "en-US",                         // the narration's language (BCP 47)
  "overview": "Plan",                      // badge of the overview videos (track "0")
  "speech": [["\\bnpm\\b", "N P M"]],      // respellings for the voice: [regex, replacement, flags?]
  "tracks": { "0": { "name": "Overview", "color": "#e9eef6" }, "A": { "name": "Storage", "color": "#2dd4bf" } },
  "phases": [{ "id": "A1", "track": "A", "short": "Disk cache" }],
  "services": { "api": { "label": "API", "cap": "port 8080" } },   // for machines scenes
  "hosts": [{ "id": "pc", "label": "Laptop", "svcs": ["api"] }],   // for machines scenes
  "videos": [ /* see below */ ],
  "status": "completed", "completedAt": "2026-12-01", "note": "Shipped in v2"   // set by `plan-b status`
}
```

A video:

```jsonc
{
  "id": "A1",                // letters, digits, dashes; also the name of its report and its comments
  "code": "A1",              // optional short badge (at most 6 characters)
  "track": "A",
  "title": "Disk cache",
  "tagline": "One line under the title",
  "needs": ["A0"],           // phases it depends on
  "when": "renders pass 2 s", // only for a phase built on a trigger
  "scenes": [ /* see below */ ]
}
```

Every scene has `kind`, an optional `title` and `say`, its narration lines. Line *i* is step
*i* of the picture. A line is a string, or `{ "t": "caption", "say": "spoken text",
"who": "Speaker", "color": "#f2c14e" }`. Each line gets an estimated length (14 characters
a second, at least 2 s), and the player waits when the voice takes longer. Keep lines to
one or two sentences.

| kind | fields |
| --- | --- |
| `title` | (none) shows the video's badge, title, tagline and needs |
| `bullets` | `items: [{ t, s?, at? }]`: `at` is the line that reveals it |
| `flow` | `cols`, `rows`, `nodes: [{ id, label, sub?, col, row, at?, tone? }]`, `edges: [{ from, to, label?, dashed? }]`, `steps?: [{ on: [ids], banner? }]` |
| `terminal` | `header?`, `lines: [{ t, c?: tone or "hi", at? }]` |
| `table` | `cols: [..]`, `widths?` (CSS grid columns), `rows: [{ cells: [..], at? }]` |
| `cards` | `cards: [{ h, t, tone? }]` |
| `gantt` | `total`, `panels: [{ label, tone, rows: [{ label, bars: [{ t, a, b, kind?: wait/bad/load }] }], note? }]`: one panel per line |
| `map` | `steps: [{ on: [phase ids] }]`: the plan's phases, lit per line |
| `machines` | `hosts?`, `steps: [{ svc: { <id>: { run?, queue?, state?, note? } }, banner? }]` |
| `images` | `cols?`, `items: [{ src, cap, tone?, badge?, at? }]`: `src` is a path inside `media/` |
| `board`, `hexboard` | `steps: [{ pieces: [{ id, at: "d1", side: "a"/"b", kind?, label? }], marks?, arrows?, banner?, notes? }]`, plus `size?`/`rows?`, `walls?`, `legend?` |

Tones are `ok`, `bad`, `warn`, `info` and `dim`. `examples/plans/demo/tour/plan.json` uses
most kinds.

### doc.md, reports and progress

- `doc.md` is a document the owner comments on by block or by selection. A paragraph that
  is only a link to `#video:<id>` plays that video there. An image is written as
  `![caption](media/file.jpg)`.
- `reports/<id>.md` is a written report shown under video `<id>`: what was found or
  decided. A paragraph made only of images is shown as a gallery.
- A question for the owner is a quote that starts with `[!QUESTION]`. It counts as open
  until the owner answers it in a thread, or until an answer is written right after it in
  a paragraph that starts with a bold marker: `**Answer:** …` or `**Decided** (date): …`.

  ```markdown
  > [!QUESTION]
  > Should the cache live on disk or in memory?
  ```

- `phases.json` holds the progress of each video id: `{ "A1": { "status":
  "in-progress", "note": "…", "updatedAt": "2026-12-01T10:00:00Z", "prs": [{ "repo",
  "number", "title", "state", "url" }], "commits": [{ "repo", "sha", "title", "url?" }]
  } }`. The status is `pending`, `in-progress`, `done` or `dropped`.

## Answering the owner

The server must be running (`pnpm serve`). The CLI talks to it with the token.

```bash
pnpm plan-b plans                                # every plan, with how many threads wait
```

```bash
pnpm plan-b threads <project>/<plan>             # the threads waiting for you, in full
```

```bash
pnpm plan-b threads <project>/<plan> images <id> # download a thread's images to look at them
```

```bash
pnpm plan-b threads <project>/<plan> answer <id> answer.md   # or "-" to read stdin
```

A thread tells you where it sits: a video's scene and line, a document block with its
section, or a quoted selection. Answer in Markdown. Answer the question that was asked. If
the answer changes the plan, change the plan too and say so.

Tickets hold work on a project that sits outside any plan:

```bash
pnpm plan-b tickets                              # live tickets whose last word is the owner's
```

```bash
pnpm plan-b tickets reply <n> reply.md
```

```bash
pnpm plan-b tickets status <n> done
```

## Where things are

- `engine/`: the Remotion compositions (scenes, timing, speech respelling). They run in the
  page only.
- `server/`: the HTTP server (`node:http`). It does the security checks, reads plan
  folders, and handles threads, tickets and the agent API.
- `shared/`: types and logic used by the server, the page and the CLI: the validator,
  Markdown blocks and questions, and threads.
- `web/`: the page (React and Vite). `src/player/narrator.ts` keeps the voice and the
  picture in step.
- `cli/`: `plan-b`.
- `test/`: `node --test`.
