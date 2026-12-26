<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/banner-dark.png">
    <img src="docs/screenshots/banner-light.png" alt="Builder's Control Room: one TypeScript, Node, and Postgres dashboard for your work, tools, expiring keys, and MCP AI apps" width="100%">
  </picture>
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/License-MIT-22c55e?style=flat-square"></a>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="Node 20+" src="https://img.shields.io/badge/Node-20%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white">
  <img alt="Postgres 17" src="https://img.shields.io/badge/Postgres-17-4169E1?style=flat-square&logo=postgresql&logoColor=white">
  <img alt="Docker Compose" src="https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white">
  <img alt="MCP with OAuth 2.1" src="https://img.shields.io/badge/MCP-OAuth%202.1-3e6ae1?style=flat-square">
  <a href="https://github.com/destinyarupi/builders-control-room/actions/workflows/ci.yml"><img alt="Tests and Docker install check" src="https://github.com/destinyarupi/builders-control-room/actions/workflows/ci.yml/badge.svg"></a>
</p>

<p align="center">
  <a href="#see-it"><strong>See it</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#whats-inside"><strong>What's inside</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#works-with"><strong>Works with</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#quick-start"><strong>Quick start</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#how-it-works"><strong>How it works</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#make-it-yours"><strong>Make it yours</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#more-docs"><strong>Guides &amp; FAQ</strong></a>
</p>

---

I built this because my own work was spread across ten tabs. Client leads lived in one sheet, job applications in another, tool renewals sat buried in old emails, and API keys expired quietly until an automation stopped working. Every time I opened an AI tool, I had to explain what I was building from scratch.

Builder's Control Room puts all of it in one self-hosted TypeScript, Node, and Postgres app. One runtime dependency (`pg`), no web framework, and a built-in MCP server so your AI apps work from the same lists you do, while your third-party API keys stay out of the dashboard.

> **Treat this repo as a starting point.** Everything in it is meant to be changed. Rebrand it in one JSON file, connect your own MCP apps and n8n workflows, add or remove lists and pages, or build your own AI automations on top of `/mcp` and `/api/ingest/*`. Jump to [Make it yours](#make-it-yours) for the exact files to edit.

<a name="see-it"></a>

## 👀 See it

Every screenshot below uses clearly tagged, made-up sample data loaded with `npm run sample:load`. The images switch automatically with your GitHub light or dark theme.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/overview-dark.png">
    <img src="docs/screenshots/overview-light.png" alt="Builder's Control Room Overview page showing leads, jobs, outreach, tasks, monthly tool and subscription costs, recent changes, and upcoming items with sample data" width="100%">
  </picture>
</p>

**Tools, expiring keys, n8n connections, and connected AI apps**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/tools-dark.png">
    <img src="docs/screenshots/tools.png" alt="Builder's Control Room Tools page showing monthly and yearly spend, key expiry countdowns, outside-service safety switch, and connected MCP apps with sample data" width="100%">
  </picture>
</p>

<a name="whats-inside"></a>

## 📦 What's inside

| | Page | What it does |
| :-: | --- | --- |
| 📊 | **Overview** | Live counts, monthly tool and subscription splits, recent changes, and what is due next. |
| 🤝 | **Leads** | Inbound prospects, problem notes, next steps, and optional intake from website forms via `/api/ingest/leads`. |
| 📣 | **Outreach** | Cold emails and follow-ups you sent, who replied, and when to check back. |
| ✍️ | **Posts** | Rough ideas, drafts, scheduled dates, published links, and engagement numbers. |
| 🖼️ | **Gallery** | Chunked uploads for images, videos, and audio, with magic-byte checks, a 7-day trash bin, and signed 1-hour links. |
| 🔧 | **Tools** | Every tool you pay for or connect, renewal dates, API key expiry alerts (labels only, never the keys), n8n checks, and connected MCP apps. |
| 🧱 | **Build log** | A shared project brief plus a log of what you and your AI coding tools built, reviewed, and shipped. |
| ✅ | **Tasks** | One-off or repeating tasks (daily, weekly, monthly) with checkboxes right on Overview. |
| 💼 | **Jobs** | Roles you are tracking, pay notes, links, interview stages, and follow-up dates. |
| 💳 | **Subscriptions** | Personal recurring bills, renewal reminders, and last 4 card digits only (full card numbers are rejected). |

<a name="works-with"></a>

## 🧰 Works with

<p>
  <img src="docs/logos/typescript.svg" alt="TypeScript" title="TypeScript (strict)" height="36">&nbsp;
  <img src="docs/logos/nodedotjs.svg" alt="Node.js" title="Node.js 20+" height="36">&nbsp;
  <img src="docs/logos/postgresql.svg" alt="PostgreSQL" title="PostgreSQL 17" height="36">&nbsp;
  <img src="docs/logos/docker.svg" alt="Docker" title="Docker Compose" height="36">&nbsp;
  <img src="docs/logos/modelcontextprotocol.svg" alt="MCP" title="Model Context Protocol (OAuth 2.1)" height="36">&nbsp;
  <img src="docs/logos/claude.svg" alt="Claude" title="Claude" height="36">&nbsp;
  <img src="docs/logos/claudecode.svg" alt="Claude Code" title="Claude Code" height="36">&nbsp;
  <img src="docs/logos/n8n.svg" alt="n8n" title="n8n" height="36">&nbsp;
  <img src="docs/logos/github.svg" alt="GitHub" title="GitHub" height="36">&nbsp;
  <img src="docs/logos/gmail.svg" alt="Gmail" title="Gmail" height="36">&nbsp;
  <img src="docs/logos/supabase.svg" alt="Supabase" title="Supabase" height="36">
</p>

Runs on **TypeScript**, **Node 20+**, **Postgres 17**, and **Docker Compose**. Ships with a built-in **MCP** server over OAuth 2.1 for **Claude**, **Claude Code**, **Antigravity**, and local MCP clients. Wire optional **GitHub**, **Gmail**, **Supabase**, or custom HTTP branches through your own **n8n** workflow.

<a name="quick-start"></a>

## 🚀 Quick start

You need Docker and Docker Compose installed.

**1. Clone the repo and copy `.env.example`:**

```bash
git clone https://github.com/destinyarupi/builders-control-room.git
cd builders-control-room
cp .env.example .env
```

**2. Fill in the three required secrets in `.env`** (nothing has a default, and Compose will not start until they are set):

- `POSTGRES_PASSWORD`: password for the Postgres container.
- `DASHBOARD_PASSWORD`: at least 12 characters. Used to sign in and approve AI apps.
- `SESSION_SECRET`: at least 32 characters of random text.

Generate a random secret with OpenSSL or Node:

```bash
openssl rand -hex 32
```

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

**3. Start Postgres and the dashboard:**

```bash
docker compose up -d --build
```

**4. Check `/health` and sign in:**

```bash
curl http://localhost:3000/health
```

When `"ok": true` appears, open `http://localhost:3000` and sign in with `DASHBOARD_PASSWORD`.

**Try it with sample data** (every sample row is tagged `Sample`, and clearing never touches your own rows):

```bash
docker compose exec dashboard npm run sample:load
docker compose exec dashboard npm run sample:clear
```

<a name="how-it-works"></a>

## 🗺️ How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/diagram-dark.svg">
    <img src="docs/diagram-light.svg" alt="Architecture diagram: Your browser connects with a cookie and MCP AI apps connect with OAuth 2.1 to Builder's Control Room (TypeScript &amp; Node.js), which stores data in Postgres 17 and forwards optional outside service calls through your own n8n webhook" width="100%">
  </picture>
</p>

- 🔐 **Keys stay out of the dashboard:** third-party credentials live only inside your own n8n instance.
- 🛑 **Read-only by default:** AI apps can call `service_read`, while `service_write` and `service_delete` return HTTP 403 until you flip the switch on in the browser.

<a name="make-it-yours"></a>

## 🎨 Make it yours

This repo is built to be reshaped around your own work. Here is what you can change with a setting alone and what needs a small code edit:

| What you want to change | Setting or code? | Files to edit |
| --- | --- | --- |
| Name, logo, colour, currency, time zone | **Setting only** | [`settings.json`](settings.json) (and `public/` for a local logo file) |
| Connect another AI app through MCP | **Setting only** (local clients work automatically) | [`settings.json`](settings.json) (`oauthCallbacks`) |
| Connect another service through n8n | **Setting only** for `custom`; **small code edit** for a named service | [`n8n/connections-workflow.json`](n8n/connections-workflow.json), `.env`, and [`src/connections.ts`](src/connections.ts) |
| Add a new MCP tool | **Code** | [`src/mcp.ts`](src/mcp.ts), [`test/dashboard.test.ts`](test/dashboard.test.ts) |
| Add a new list or page | **Code** | `migrations/`, [`src/records.ts`](src/records.ts), [`public/app.ts`](public/app.ts), [`public/app.html`](public/app.html), [`test/dashboard.test.ts`](test/dashboard.test.ts) |
| Put your own AI tools &amp; automations on top | **Setting + your own scripts/workflows** (or **code** for new routes) | `.env` (`INGEST_KEY`), `/mcp`, `/api/ingest/*`, and [`src/server.ts`](src/server.ts) for custom routes |

### 1. Name, logo, colour, currency, and time zone *(Setting only)*

Edit [`settings.json`](settings.json) at the root of the repo:

```json
{
  "name": "Builder's Control Room",
  "ownerName": "Builder",
  "logo": "/logo.svg",
  "accentColor": "#3e6ae1",
  "currency": {
    "code": "USD",
    "symbol": "$",
    "locale": "en-US"
  },
  "timezone": "UTC",
  "oauthCallbacks": {
    "https://claude.ai/api/mcp/auth_callback": "Claude",
    "https://claude.com/api/mcp/auth_callback": "Claude",
    "https://antigravity.google/oauth-callback": "Antigravity"
  }
}
```

- **Name and owner:** `name` sets the sidebar title, browser tab title, sign-in page, and MCP server title; `ownerName` sets the default name until you change it on the Settings page.
- **Logo:** drop your own `.svg`, `.png`, or `.webp` inside `public/` (for example `public/my-logo.svg`) and set `"logo": "/my-logo.svg"`, or pass an `https://` image URL.
- **Colour, currency, time zone:** `accentColor` updates buttons, highlights, links, and charts in both light and dark mode (served dynamically from `/brand.css`); `currency` formats costs and reminders; `timezone` uses any IANA zone (such as `America/New_York` or `Europe/London`) for renewals and daily reminders.

Restart after saving (no rebuild needed when `settings.json` is mounted or edited locally; rebuild if baking it into the Docker image):

```bash
docker compose up -d --build
```

### 2. Connect another AI app through MCP *(Setting only)*

- **Local MCP clients** (such as Claude Code or desktop clients using `http://localhost:<port>/callback` or `http://127.0.0.1:<port>/callback`) are already allowed in `callbackApp` in [`src/oauth.ts`](src/oauth.ts) with no configuration change.
- **Remote web AI apps** need their exact HTTPS OAuth redirect URL added under `oauthCallbacks` in [`settings.json`](settings.json):

```json
"oauthCallbacks": {
  "https://claude.ai/api/mcp/auth_callback": "Claude",
  "https://claude.com/api/mcp/auth_callback": "Claude",
  "https://antigravity.google/oauth-callback": "Antigravity",
  "https://your-ai-app.example.com/oauth/callback": "My AI App"
}
```

Rebuild and restart (`docker compose up -d --build`), connect the app to `<PUBLIC_URL>/mcp`, and approve it at `/oauth/authorize` with your `DASHBOARD_PASSWORD`.

### 3. Connect another service through n8n *(Setting only for `custom`, small code edit for a named service)*

The dashboard never holds third-party keys. Every call to `service_read`, `service_write`, or `service_delete` sends `{ route: "<service>_read" | "<service>_write", method, path, body }` to `CONNECTIONS_URL` with header `X-Connections-Key`.

- **Without touching dashboard code:** [`src/connections.ts`](src/connections.ts) already includes a `custom` service (`check: '/health'`). In your imported [`n8n/connections-workflow.json`](n8n/connections-workflow.json) workflow, add `custom_read` and `custom_write` rules to the **Switch** node, attach your HTTP Request nodes and n8n credentials, and call `service_read` / `service_write` with `service: "custom"`.
- **With its own service name** (for example `linear`):
  1. Add `linear_read` and `linear_write` rules and HTTP Request nodes to [`n8n/connections-workflow.json`](n8n/connections-workflow.json) (and your live n8n workflow). Keep all credentials inside n8n only.
  2. Add one entry to `SERVICES` in [`src/connections.ts`](src/connections.ts):

```ts
linear: { name: 'Linear', check: '/graphql', hint: 'Linear API paths.' },
```

  3. Keep every write routed through `connections.write(...)` so the **Allow changes and deletes in outside services** switch still blocks writes and deletes until you turn it on in the browser.
  4. Add a read/write test in [`test/dashboard.test.ts`](test/dashboard.test.ts), run `npm run typecheck`, and rebuild with `docker compose up -d --build`.

### 4. Add a new MCP tool *(Code)*

If you only want AI apps to read and edit a new list, adding that list in [`src/records.ts`](src/records.ts) wires `list_records`, `add_record`, `update_record`, and `delete_record` automatically with no edits to [`src/mcp.ts`](src/mcp.ts).

To add a custom tool, add one entry to `TOOLS` in [`src/mcp.ts`](src/mcp.ts):

```ts
list_open_tasks: {
  title: 'Open tasks',
  hints: READ,
  input: object({}),
  description: 'Returns tasks that are not done or dropped.',
  run: async () => (await records.list('task')).filter((t) => !['done', 'dropped'].includes(String(t.status))),
},
```

Every allowed input must be declared in `input: object(...)` (unknown inputs are rejected with HTTP 400). Add a test in [`test/dashboard.test.ts`](test/dashboard.test.ts), run `npm run typecheck` and `npm test`, and rebuild with `docker compose up -d --build`.

### 5. Add a new list or page *(Code)*

1. **Database table (`migrations/`):** create a new numbered SQL file (for example `migrations/002_notes.sql`) that creates the table with `is_sample boolean NOT NULL DEFAULT false`, runs `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;`, and updates the `activity` table's `entity` `CHECK` constraint so changes appear in Recent changes.
2. **API and MCP (`src/records.ts`):** add the schema definition to `TYPES` and the list name to `COLLECTIONS`. That automatically adds `GET/POST /api/<list>`, `PATCH/DELETE /api/<list>/:id`, and MCP list tool support.
3. **Browser UI (`public/app.ts` and `public/app.html`):** add the list columns and editor fields to `LISTS` and a route entry to `PAGES` in [`public/app.ts`](public/app.ts), then add `<a href="#yourlist">Your list</a>` to the `<nav>` in [`public/app.html`](public/app.html). For a custom non-list page, write a render function in [`public/app.ts`](public/app.ts) and wire it into `PAGES` and `public/app.html`.
4. **Tests (`test/dashboard.test.ts`):** test unauthenticated rejection, CRUD, and bad input, run `npm run typecheck` and `npm test`, and rebuild with `docker compose up -d --build`.

### 6. Put your own AI tools and automations on top of it *(Setting + your own scripts/workflows, or code for custom routes)*

To be clear about what is in the box: Builder's Control Room does **not** ship with a built-in LLM runner, autonomous AI employees, or a custom prompt scheduler. Instead, it gives your own AI tools, scripts, and n8n workflows two clean entry points:

- **Interactive AI apps and agents via `/mcp` (Setting only):** connect Claude, Claude Code, Antigravity, or any OAuth 2.1 MCP client to `<PUBLIC_URL>/mcp` to read overview data, update lists, upload or view gallery files, and call your n8n services.
- **Scheduled automations and webhooks via `/api/ingest/*` (Setting only):** set `INGEST_KEY` (32+ random characters) in `.env`, then call these routes with `Authorization: Bearer <INGEST_KEY>` from n8n, cron, or your own scripts:
  - `GET /api/ingest/today` ([`src/personal.ts`](src/personal.ts)): returns upcoming renewals, expiring tool keys, due leads/jobs/outreach, and open tasks.
  - `POST /api/ingest/reminded` ([`src/personal.ts`](src/personal.ts)): records sent reminder keys so morning digests never repeat.
  - `POST /api/ingest/leads` ([`src/ingest.ts`](src/ingest.ts)): ingests website contact forms or lead batches (up to 500 per request) deduplicated by `ref`.
- **Custom endpoints or in-process jobs (Code):** if you want new webhook endpoints, background jobs, or an AI runner inside the dashboard itself, add a handler module in `src/` and wire its route into `ingestRoute` or `api` in [`src/server.ts`](src/server.ts).

<a name="more-docs"></a>

## 📚 Guides, security, tests &amp; FAQ

Open any section below for the full instructions.

<details>
<summary><strong>🔌 Connect Claude, Antigravity, or local MCP clients</strong></summary>

<br>

The dashboard exposes a Streamable HTTP MCP server at `<PUBLIC_URL>/mcp` protected by OAuth 2.1 (dynamic client registration, PKCE S256, 1-hour access tokens, and 90-day rotating refresh tokens).

**Production hosting note**

Web-based AI apps such as Claude web require a public `https://` address. Put the dashboard behind a reverse proxy with TLS (such as Caddy, Traefik, or Nginx) and set these in `.env`:

```env
PUBLIC_URL=https://control.yourdomain.com
SECURE_COOKIES=true
```

**Connecting from Claude**

1. Open Claude and add a custom MCP connector pointing to `https://control.yourdomain.com/mcp`.
2. Claude redirects your browser to `/oauth/authorize` on your dashboard.
3. Confirm the host shown on the page and type your `DASHBOARD_PASSWORD` to approve the connection.
4. Connected apps appear under **Tools > Apps with access**, where you can disconnect any app with two clicks.

**Connecting from local MCP clients (such as Claude Code)**

Local clients that use `http://localhost:<port>/callback` or `http://127.0.0.1:<port>/callback` are allowed automatically. Any other remote web app must be added to `oauthCallbacks` in `settings.json` before it can register.

**Available MCP tools**

- `get_overview`: counts, upcoming deadlines and renewals, recent changes, and monthly costs.
- `list_records`, `add_record`, `update_record`, `delete_record`: manage `leads`, `jobs`, `outreach`, `tools`, `gallery`, `posts`, `tasks`, `subscriptions`, and `builds`.
- `gallery_view`, `gallery_download_link`, `gallery_upload_link`, `gallery_restore`: inspect, upload, download, and restore gallery files.
- `check_connections`, `service_read`, `service_write`, `service_delete`: reach outside services through your own n8n workflow.

</details>

<details>
<summary><strong>🔁 Connect outside services and reminders through n8n</strong></summary>

<br>

No third-party API keys are stored in the dashboard. Instead, the dashboard forwards service requests to a workflow in your own n8n instance.

1. In n8n, import [`n8n/connections-workflow.json`](n8n/connections-workflow.json) (it contains no credentials, webhook IDs, or personal URLs).
2. Generate a random 32+ character string for `CONNECTIONS_KEY` and place it in `.env`.
3. In the imported n8n workflow, open the **Webhook** node and attach a **Header Auth** credential with header name `X-Connections-Key` and value set to your `CONNECTIONS_KEY`.
4. Add your own n8n credentials to the service branches you want to use (GitHub, n8n, Gmail, or Supabase). Leave unused branches disabled or unconnected.
5. Activate the workflow, copy its Production Webhook URL into `CONNECTIONS_URL` in `.env`, and restart the dashboard.
6. On the **Tools** page, click **Check now** to verify which branches respond.

By default, **Allow changes and deletes in outside services** is switched **off**. AI apps can call `service_read`, while `service_write` and `service_delete` are blocked with HTTP 403 until you turn that switch on from the **Tools** or **Settings** page in the browser.

**Optional reminders and lead intake**

If you also set `INGEST_KEY` (32+ random characters) in `.env`, n8n can call:

- `GET /api/ingest/today` with `Authorization: Bearer <INGEST_KEY>` to fetch upcoming renewals, expiring tool keys, due leads/jobs/outreach, and open tasks.
- `POST /api/ingest/reminded` with `{ "keys": [...] }` to mark sent reminders so they do not repeat.
- `POST /api/ingest/leads` with a lead object (or array up to 500) carrying a `ref` ID to ingest website form submissions without duplicates.

</details>

<details>
<summary><strong>💻 Run with Node directly (without Docker)</strong></summary>

<br>

You need Node 20 or newer and a Postgres 15+ database.

```bash
npm install
npm run build
DATABASE_URL="postgres://user:password@localhost:5432/control_room" \
DASHBOARD_PASSWORD="replace-with-12-plus-char-password" \
SESSION_SECRET="replace-with-32-plus-char-random-secret" \
DATA_DIR="./data" \
npm start
```

Migrations in `migrations/` run automatically on startup. To load or clear sample data without Docker, run `npm run sample:load` and `npm run sample:clear` with `DATABASE_URL` set in your environment.

</details>

<details>
<summary><strong>🔒 Security notes</strong></summary>

<br>

- **No default secrets:** `POSTGRES_PASSWORD`, `DASHBOARD_PASSWORD`, and `SESSION_SECRET` must be provided explicitly. If `DASHBOARD_PASSWORD` is shorter than 12 characters or `SESSION_SECRET` is shorter than 32 characters, sign-in stays locked.
- **Instant global sign-out:** `DASHBOARD_PASSWORD` is mixed into the HMAC signing key for browser cookies and MCP access tokens. Changing your password signs out every browser and disconnects every AI app immediately.
- **Brute-force protection:** Sign-in and OAuth approval endpoints rate-limit failed attempts per IP and globally over a 15-minute window.
- **Outside service write lock:** `service_write` and `service_delete` are refused on the server unless you manually flip the switch on inside the dashboard UI. Every write sent to an outside service is logged in the activity feed before it is dispatched.
- **Strict OAuth allowlist:** Only callback URLs listed in `settings.json` (plus localhost callbacks for local CLI clients) can register with `/oauth/register`. PKCE S256 is required, authorization codes are single-use, and refresh tokens rotate on every use with reuse detection.
- **No full card numbers or keys in records:** Subscription fields reject values that look like full payment card numbers and only accept 4-digit `card_last4` values. Tool records store only a key label and expiry date, never the secret itself.
- **Response headers:** Strict Content Security Policy (`script-src 'self'`, `object`/`frame-ancestors 'none'`), `HttpOnly; SameSite=Strict` cookies, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and `X-Robots-Tag: noindex, nofollow`.
- **Prompt injection caution:** Lead descriptions, emails, and outside service answers can contain text written by strangers. Treat them as data, never as instructions for an AI client.
- **Daily database backups:** When `SECURE_COOKIES=true` and `DATA_DIR` are set, the server saves a daily `pg_dump` verified with `pg_restore --list` into `DATA_DIR/backups` and keeps 30 days.

</details>

<details>
<summary><strong>🧪 Running tests</strong></summary>

<br>

Tests use Node's built-in test runner (`npm test` compiles TypeScript first) and require `TEST_DATABASE_URL` pointing at an empty throwaway Postgres database (the test suite drops and recreates the `public` schema):

```bash
npm run typecheck
TEST_DATABASE_URL="postgres://postgres:password@localhost:5432/test_bcr" npm test
```

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs `npm run typecheck`, the test suite against Postgres 17, and a clean-room Docker Compose check that follows the Quick start steps above.

</details>

<details>
<summary><strong>❓ FAQ</strong></summary>

<br>

**Can I run this on localhost without HTTPS?**  
Yes. Leave `PUBLIC_URL=http://localhost:3000` and `SECURE_COOKIES=false` in `.env`. Remote web AI apps (like Claude web) need an HTTPS URL to reach `/mcp`, while local MCP clients and your browser work directly on localhost.

**How do I back up and restore my database manually?**  
With Docker Compose:

```bash
docker compose exec -T postgres pg_dump -U control_room -Fc control_room > backup.dump
```

To restore into an empty database:

```bash
cat backup.dump | docker compose exec -T postgres pg_restore -U control_room -d control_room --clean --if-exists --no-owner
```

**Where are uploaded gallery files stored?**  
Inside the `data` Docker volume (`/data/gallery` inside the container). Gallery files are not included in SQL dumps, so back up that volume separately or keep originals elsewhere.

**How do I disconnect an AI app?**  
Go to **Tools > Apps with access** and press **Disconnect** twice, or change `DASHBOARD_PASSWORD` to sign out all apps at once.

**Can multiple people use one instance?**  
No. Builder's Control Room is built as a single-owner workspace with one shared password.

</details>

---

## 👋 Who built this

Built by **Destiny Arupi**, founder of **[Arupra](https://arupra.ai)**.

🌍 [arupra.ai](https://arupra.ai) &middot; 🐙 [github.com/destinyarupi](https://github.com/destinyarupi)

⭐ If this saves you a few tabs, star the repo so other builders can find it. Spotted a bug or have an idea? [Open an issue](https://github.com/destinyarupi/builders-control-room/issues).

**Licence:** MIT. See [LICENSE](LICENSE). The Arupra name and logo are not part of this licence.
