# Security

Plan B is made to run on your own machine, for one person and their agent. The owner's
side has no password: whoever can reach the server acts as the owner. These are the
rules it enforces.

## Network

- It listens on `127.0.0.1` only. Any other `HOST` is refused unless
  `PLAN_B_ALLOW_REMOTE=1` is set, and then it prints a warning. To reach it from another
  machine, put a reverse proxy with authentication in front of it, and list the proxy's
  name in `PLAN_B_ALLOWED_HOSTS`.
- Every request needs a `Host` header from that list, so a page on another site can't
  reach the server through DNS rebinding.
- Every write under `/api/` needs an `Origin` equal to the server's own host, plus the
  header `X-Plan-B: 1`. Another site can't send that header without a preflight, and the
  server never allows a preflight.
- The agent API (`/agent/`) needs the token from `data/agent-token`, which is created with
  mode 0600 and compared in constant time. The agent API refuses any request that carries
  an `Origin` header, so a browser can't use it. It also refuses every `DELETE`.

## Content

- Plans are JSON and Markdown. The server never runs code from a plan, and the page never
  renders raw HTML from Markdown. Links keep only `http(s):`, `mailto:` or relative
  addresses.
- Every answer carries a strict Content-Security-Policy, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: no-referrer` and `Cross-Origin-Opener-Policy: same-origin`. Media and
  comment images are also served with `default-src 'none'; sandbox`.
- Media files are resolved with `realpath` and must stay inside the plan's `media/`, so a
  symlink can't lead out of it. Only fixed types are served: PNG, JPEG, WebP, GIF, MP4 and
  WebM. SVG and HTML never are.
- Uploaded images are checked by their bytes and limited to 10 MB each and 8 per message.
  The page draws each image again before upload, which strips metadata such as GPS
  positions. Images that no message names are removed after a day.
- Writes are atomic and go through one queue. A deleted plan is moved to `trash/`, never
  erased.

## Reporting a problem

Please report vulnerabilities privately through GitHub's "Report a vulnerability" on this
repository, not in a public issue.
