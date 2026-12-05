# Plan B

Plans explained in short animated videos that your browser narrates, plus documents you
comment on by block or by selection. You and a coding agent talk about a plan in threads
that sit right where the question came up. It runs on your own machine and keeps track
of many projects and discussions in one place.

- **The narration comes from your system.** The page uses the browser's
  [`speechSynthesis`](https://developer.mozilla.org/docs/Web/API/SpeechSynthesis), which
  speaks with the voices your operating system has. You don't need a speech model, audio
  files or a video render.
- **The animation is live.** Each video is a [Remotion](https://www.remotion.dev)
  composition played in the page with `@remotion/player`. The voice sets the pace: when
  a line takes longer to say than its estimate, the picture waits for it.
- **Comments sit where they belong.** You can comment on a line of a video (a scene and
  a line, not a second), on a block of a document, or on a selection inside one. A
  report's questions for you (`> [!QUESTION]`) are counted until you answer them.
- **The agent answers from the command line.** `plan-b threads` and `plan-b tickets` let
  an agent read what waits for it and reply. It can't delete anything.
- **Plans are data.** A plan is a folder with a `plan.json`, and the server never runs a
  plan's code, so opening a plan someone sent you is safe.

## Quick start

You need Node 24 and pnpm 10.

```bash
pnpm install
```

```bash
pnpm plan-b init
```

```bash
pnpm start
```

`init` copies the two example plans into `./workspace`. `start` builds the page and serves
it on <http://127.0.0.1:4320>. Open the address in Chrome, Edge, Safari or Firefox.

If the page says the browser has no voices (some Linux browsers don't have any), the
videos still play, with captions. On Linux you can install voices with `speech-dispatcher`
and `espeak-ng`, or use Chrome, which brings its own.

## A plan folder

```
workspace/
  plans/<project>/<plan>/
    plan.json        title, language, tracks, phases, videos and their scenes
    doc.md           optional: a document; a paragraph that is only [text](#video:<id>) plays that video
    reports/<id>.md  optional: a written report under a video
    phases.json      optional: progress per video (status, note, PRs, commits)
    media/           images (png, jpg, webp, gif) and clips (mp4, webm) used by scenes and texts
  data/              threads, comment images, tickets and the agent's token (never commit it)
  trash/             plans you deleted from the page, moved here and never erased
```

`plan-b new <project>/<plan>` creates a folder to fill in, and `plan-b check` validates it.
[AGENTS.md](AGENTS.md) documents every field and scene kind, and the example in
`examples/plans/demo/tour` uses most of them.

The narration language is the plan's `lang` (`en-US`, `es-ES`, and so on). Under each
video you can choose another voice and a speed from 0.75× to 1.5×. The page itself is in
English or Spanish, following your browser; the switch in the header changes it.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm start` | build the page and start the server |
| `pnpm serve` | start the server (after `pnpm build`) |
| `pnpm dev` | the page with hot reload, talking to `pnpm serve` |
| `pnpm plan-b …` | the CLI: `init`, `new`, `check`, `status`, `plans`, `threads`, `tickets` (run it with no arguments for help) |
| `pnpm typecheck`, `pnpm test`, `pnpm build` | what CI runs |

The environment variables:

- `PLAN_B_DIR`: the workspace. Default `./workspace`.
- `PORT`: the port. Default `4320`.
- `HOST`: the address the server listens on. Default `127.0.0.1`.
- `PLAN_B_ALLOW_REMOTE=1`: required for any other `HOST`.
- `PLAN_B_ALLOWED_HOSTS`: extra `Host` names to accept.
- `PLAN_B_URL`: the server the CLI talks to.

## Safety

The owner's side has no password, so Plan B listens only on your own machine. It refuses
requests from other sites and does not run plan code. [SECURITY.md](SECURITY.md) has the
details. If you expose it beyond localhost, put a reverse proxy with authentication in
front of it.

## Dependencies

The runtime dependencies are React, Remotion with its player, lucide-react for the icons,
and remark (`unified`, `remark-parse`, `remark-gfm`) for Markdown. The page builds with
Vite and Tailwind. The server is Node's own `http` module, with no framework and no
database. Versions are exact, the lockfile is committed, and no dependency runs an install
script.

**Remotion's license.** Remotion is not open source. It is free for individuals, for
companies of up to three people and for non-profits; larger companies need a company
license. Read [remotion.dev/license](https://www.remotion.dev/license) before using Plan B
at work. Plan B itself is MIT.

## En español

Plan B explica planes con videos animados que narra la voz de tu propio sistema (la API
`speechSynthesis` del navegador). Puedes comentar una frase de un video, un bloque de un
documento o un texto que selecciones, y un agente responde desde la línea de comandos.
Todo corre en tu máquina.

```bash
pnpm install
```

```bash
pnpm plan-b init
```

```bash
pnpm start
```

Abre <http://127.0.0.1:4320>. La página sale en español si tu navegador está en español, y
la narración usa el idioma de cada plan (`"lang": "es-ES"` en su `plan.json`). El ejemplo
`ejemplo/documento` se narra en español.

## License

MIT, see [LICENSE](LICENSE). Remotion has its own license (see above).
