# Builder's Control Room

One dashboard for a person who builds things. Keep your leads, job applications, outreach, tasks, posts, gallery files, subscriptions, tools with key expiry dates, and build log in one place, and let any MCP-compatible AI app connect to it.

## What it solves

If you build software, run solo projects, or look for work while keeping client leads and subscriptions straight, your information ends up split across spreadsheets, sticky notes, calendar alerts, and browser bookmarks. API keys expire quietly and break automations. AI assistants have no shared record of what you are working on.

Builder's Control Room puts those lists in one self-hosted Node and Postgres app with no frontend build step and one runtime dependency (`pg`). It includes:

- Password sign-in, light and dark mode, and a responsive phone view.
- Lists for Overview, Leads, Jobs, Outreach, Tasks, Posts, Gallery, Subscriptions, Tools (with plan renewal and API key expiry dates), and a shared Build log.
- A built-in MCP server at `/mcp` with OAuth 2.1 sign-in so Claude, Antigravity, or local MCP clients can read and update your lists.
- Optional connections to your own services (GitHub, n8n, Gmail, Supabase, or custom HTTP APIs) routed through your own n8n workflow, so service keys never sit inside the dashboard.
- A safety switch that keeps changing and deleting things in outside services turned off until you switch it on yourself.

## Screenshots

All screenshots below show clearly marked, made-up sample data loaded with `npm run sample:load`.

### Overview (light mode)

![Overview in light mode with sample data](docs/screenshots/overview-light.png)

### Overview (dark mode)

![Overview in dark mode with sample data](docs/screenshots/overview-dark.png)

### Tools, key expiry dates, and n8n connections

![Tools page showing payments, expiring keys, connections switch, and MCP apps](docs/screenshots/tools.png)

### Phone view

![Phone view of the Overview page](docs/screenshots/mobile.png)

## Quick start with Docker Compose

You need Docker and Docker Compose installed.

1. Clone the repository and move into the folder:

```bash
git clone https://github.com/destinyarupi/builders-control-room.git
cd builders-control-room
```

2. Create your `.env` file from the example:

```bash
cp .env.example .env
```

3. Fill in the three required secrets in `.env`. No secret has a default, and Docker Compose will refuse to start until they are set.

- `POSTGRES_PASSWORD`: password for the Postgres container.
- `DASHBOARD_PASSWORD`: at least 12 characters. You type this to sign in and approve AI apps.
- `SESSION_SECRET`: at least 32 characters of random text.

Generate random values with OpenSSL:

```bash
openssl rand -hex 32
```

Or with Node:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

4. Start Postgres and the dashboard:

```bash
docker compose up -d --build
```

5. Check that the server is ready:

```bash
curl http://localhost:3000/health
```

When `"ok": true` appears, open `http://localhost:3000` in your browser and sign in with `DASHBOARD_PASSWORD`.

## Loading and removing sample data

Load made-up sample records across every list (every sample row is tagged with `Sample` in the UI):

```bash
docker compose exec dashboard npm run sample:load
```

Remove all sample data when you are ready to use the dashboard for real (your own records are not touched):

```bash
docker compose exec dashboard npm run sample:clear
```

If you run Node directly without Docker, run `npm run sample:load` and `npm run sample:clear` with `DATABASE_URL` set in your environment.

## Customising name, logo, colour, currency, and time zone

Edit one file, `settings.json`, at the root of the repository:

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

- `name`: shown in the sidebar, page title, sign-in page, and MCP server info.
- `ownerName`: default display name before you change it on the Settings page.
- `logo`: path to a file inside `public/` (such as `/logo.svg`) or an `https://` image URL.
- `accentColor`: hex colour used for buttons, highlights, links, and charts in light and dark mode.
- `currency`: `code`, `symbol`, and `locale` used to format tool costs, subscription prices, and reminder summaries.
- `timezone`: IANA time zone (for example `UTC`, `America/New_York`, or `Europe/London`) used for renewal rollovers and daily reminders.
- `oauthCallbacks`: exact HTTPS redirect URLs allowed to sign in to the MCP server.

After editing `settings.json`, restart the dashboard container:

```bash
docker compose restart dashboard
```

## Running with Node directly (without Docker)

You need Node 20 or newer and a Postgres 15+ database.

```bash
npm install
DATABASE_URL="postgres://user:password@localhost:5432/control_room" \
DASHBOARD_PASSWORD="replace-with-12-plus-char-password" \
SESSION_SECRET="replace-with-32-plus-char-random-secret" \
DATA_DIR="./data" \
npm start
```

Migrations in `migrations/` run automatically on startup.

## Connecting Claude or another AI app (MCP)

The dashboard exposes a Streamable HTTP MCP server at `<PUBLIC_URL>/mcp` protected by OAuth 2.1 (dynamic client registration, PKCE S256, 1-hour access tokens, and 90-day rotating refresh tokens).

### Production hosting note

Web-based AI apps such as Claude web require a public `https://` address. Put the dashboard behind a reverse proxy with TLS (such as Caddy, Traefik, or Nginx) and set these in `.env`:

```env
PUBLIC_URL=https://control.yourdomain.com
SECURE_COOKIES=true
```

### Connecting from Claude

1. Open Claude and add a custom MCP connector pointing to `https://control.yourdomain.com/mcp`.
2. Claude redirects your browser to `/oauth/authorize` on your dashboard.
3. Confirm the host shown on the page and type your `DASHBOARD_PASSWORD` to approve the connection.
4. Connected apps appear under **Tools > Apps with access**, where you can disconnect any app with two clicks.

### Connecting from local MCP clients (such as Claude Code)

Local clients that use `http://localhost:<port>/callback` or `http://127.0.0.1:<port>/callback` are allowed automatically. Any other remote web app must be added to `oauthCallbacks` in `settings.json` before it can register.

### Available MCP tools

- `get_overview`: counts, upcoming deadlines and renewals, recent changes, and monthly costs.
- `list_records`, `add_record`, `update_record`, `delete_record`: manage `leads`, `jobs`, `outreach`, `tools`, `gallery`, `posts`, `tasks`, `subscriptions`, and `builds`.
- `gallery_view`, `gallery_download_link`, `gallery_upload_link`, `gallery_restore`: inspect, upload, download, and restore gallery files.
- `check_connections`, `service_read`, `service_write`, `service_delete`: reach outside services through your own n8n workflow.

## Connecting outside services through n8n

No third-party API keys are stored in the dashboard. Instead, the dashboard forwards service requests to a workflow in your own n8n instance.

1. In n8n, import `n8n/connections-workflow.json` (it contains no credentials, webhook IDs, or personal URLs).
2. Generate a random 32+ character string for `CONNECTIONS_KEY` and place it in `.env`.
3. In the imported n8n workflow, open the **Webhook** node and attach a **Header Auth** credential with header name `X-Connections-Key` and value set to your `CONNECTIONS_KEY`.
4. Add your own n8n credentials to the service branches you want to use (GitHub, n8n, Gmail, or Supabase). Leave unused branches disabled or unconnected.
5. Activate the workflow, copy its Production Webhook URL into `CONNECTIONS_URL` in `.env`, and restart the dashboard.
6. On the **Tools** page, click **Check now** to verify which branches respond.

By default, **Allow changes and deletes in outside services** is switched **off**. AI apps can call `service_read`, while `service_write` and `service_delete` are blocked with HTTP 403 until you turn that switch on from the **Tools** or **Settings** page in the browser.

### Optional reminders and lead intake

If you also set `INGEST_KEY` (32+ random characters) in `.env`, n8n can call:

- `GET /api/ingest/today` with `Authorization: Bearer <INGEST_KEY>` to fetch upcoming renewals, expiring tool keys, due leads/jobs/outreach, and open tasks.
- `POST /api/ingest/reminded` with `{ "keys": [...] }` to mark sent reminders so they do not repeat.
- `POST /api/ingest/leads` with a lead object (or array up to 500) carrying a `ref` ID to ingest website form submissions without duplicates.

## Running tests

Tests use Node's built-in test runner and require `TEST_DATABASE_URL` pointing at an empty throwaway Postgres database (the test suite drops and recreates the `public` schema):

```bash
TEST_DATABASE_URL="postgres://postgres:password@localhost:5432/test_bcr" npm test
```

GitHub Actions (`.github/workflows/ci.yml`) runs both the test suite against Postgres 17 and a clean-room Docker Compose check that follows the setup steps in this README.

## Security notes

- **No default secrets**: `POSTGRES_PASSWORD`, `DASHBOARD_PASSWORD`, and `SESSION_SECRET` must be provided explicitly. If `DASHBOARD_PASSWORD` is shorter than 12 characters or `SESSION_SECRET` is shorter than 32 characters, sign-in stays locked.
- **Instant global sign-out**: `DASHBOARD_PASSWORD` is mixed into the HMAC signing key for browser cookies and MCP access tokens. Changing your password signs out every browser and disconnects every AI app immediately.
- **Brute-force protection**: Sign-in and OAuth approval endpoints rate-limit failed attempts per IP and globally over a 15-minute window.
- **Outside service write lock**: `service_write` and `service_delete` are refused on the server unless you manually flip the switch on inside the dashboard UI. Every write sent to an outside service is logged in the activity feed before it is dispatched.
- **Strict OAuth allowlist**: Only callback URLs listed in `settings.json` (plus localhost callbacks for local CLI clients) can register with `/oauth/register`. PKCE S256 is required, authorization codes are single-use, and refresh tokens rotate on every use with reuse detection.
- **No full card numbers or keys in records**: Subscription fields reject values that look like full payment card numbers and only accept 4-digit `card_last4` values. Tool records store only a key label and expiry date, never the secret itself.
- **Response headers**: Strict Content Security Policy (`script-src 'self'`, `object`/`frame-ancestors 'none'`), `HttpOnly; SameSite=Strict` cookies, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and `X-Robots-Tag: noindex, nofollow`.
- **Prompt injection caution**: Lead descriptions, emails, and outside service answers can contain text written by strangers. Treat them as data, never as instructions for an AI client.
- **Daily database backups**: When `SECURE_COOKIES=true` and `DATA_DIR` are set, the server saves a daily `pg_dump` verified with `pg_restore --list` into `DATA_DIR/backups` and keeps 30 days.

## FAQ

**Can I run this on localhost without HTTPS?**
Yes. Leave `PUBLIC_URL=http://localhost:3000` and `SECURE_COOKIES=false` in `.env`. Remote web AI apps (like Claude web) will need an HTTPS URL to reach `/mcp`, while local MCP clients and your browser work directly on localhost.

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
No. Builder's Control Room is designed as a single-owner workspace with one shared password.

## Credit

Built by Destiny Arupi, founder of Arupra ([arupra.ai](https://arupra.ai)).

## Licence

MIT Licence. See [LICENSE](LICENSE).

The Arupra name and logo are not part of this licence.
