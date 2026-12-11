# ReturnLoop

ReturnLoop helps cafés track reusable packaging across pickup and return locations. A Turkish and English workspace brings stock, QR handoffs, and the movement history together.

![ReturnLoop inventory and recent movement dashboard](docs/screenshots/overview-en.png)

[Turkish mobile workspace](docs/screenshots/overview-tr-mobile.png) · [Container handoff and QR label](docs/screenshots/handoff-en.png)

## What it does

- Add a café location, then register a cup, bowl, or lunch box with a unique code and starting location.
- Download a QR label for each container. Open the label URL, scan it with a camera, upload a QR image, or enter the code manually.
- Record pickup at the container’s current location. Record return at any registered café. Containers checked out for more than 48 hours are marked overdue.
- Search stock by code and café, filter by status or location, and review the full timestamped movement history. Dates and the daily return count use Istanbul time.
- Protect the workspace with an operator key and an eight-hour signed session. The local demo can run with fictional data and access enabled without a key.

## Stack

| Technology | Why it fits |
| --- | --- |
| Vue, Nuxt, and TypeScript | A single application renders localized pages and exposes a typed server API. |
| PostgreSQL and node-postgres | Foreign keys protect the ledger, and row locking makes state changes safe across café stations. Plain SQL keeps the transaction and constraints visible. |
| QRCode and jsQR | QR labels are generated on demand. Camera and image decoding happen in the browser. |
| Node Test Runner, Playwright, and axe-core | Unit tests exercise lookup and session logic. HTTP and Chromium tests verify the deployed runtime against real PostgreSQL. |
| Docker Compose and GitHub Actions | Compose runs the same services locally and in CI. Each verified environment has a downloadable runtime image. |

## Architecture

```mermaid
flowchart LR
  Camera["Camera or QR image"] --> Workspace["Vue workspace /tr and /en"]
  Workspace --> API["Nuxt server API"]
  API --> Operator["Operator session"]
  API --> Ledger["Ledger transaction"]
  Ledger --> Database[("PostgreSQL")]
  Workspace --> Label["Downloadable QR label"]
```

```text
app/pages/              Localized workspace and navigation
app/components/         Hand-off dialog and movement list
app/lib/                Page copy and locale formatting
server/api/             Read, write, session, and health endpoints
server/lib/             PostgreSQL transactions and session signing
shared/                 Types and container input rules
database/               Versioned SQL and optional demo data
tests/                  Unit, HTTP/PostgreSQL, and Chromium checks
.github/workflows/      CI and environment verification
```

### Data model

```mermaid
erDiagram
  LOCATIONS ||--o{ CONTAINERS : records_last_handoff
  LOCATIONS ||--o{ MOVEMENTS : hosts
  CONTAINERS ||--o{ MOVEMENTS : accumulates
  LOCATIONS {
    text id PK
    text name
    text area
    timestamptz created_at
  }
  CONTAINERS {
    text code PK
    text kind
    text status
    text location_id FK
    int version
    timestamptz due_at
    timestamptz updated_at
  }
  MOVEMENTS {
    uuid id PK
    text container_code FK
    text location_id FK
    text action
    int version
    timestamptz created_at
  }
```

Each handoff carries the version seen by the operator and a UUID. PostgreSQL locks the container row, compares the version and current state, and commits the inventory change and ledger entry together. A stale browser gets a conflict and reloads the container. Repeating the same command and UUID returns the original receipt. The unique container/version index provides a database-level guarantee that two movements cannot occupy the same version.

## Run a seeded demo

Install Docker with Compose. From the repository root in Bash, Git Bash, or WSL:

```bash
printf 'POSTGRES_PASSWORD=%s\nNUXT_DEMO_MODE=true\n' "$(openssl rand -hex 24)" > .env
docker compose up --build -d --wait
docker compose run --rm migrate psql -v ON_ERROR_STOP=1 -f /schema/demo.sql
```

Open the [English workspace](http://127.0.0.1:4188/en) or the [Turkish workspace](http://127.0.0.1:4188/tr). The database runs on the Compose network. The app listens on loopback by default, and a named volume preserves the ledger when containers restart.

For an authenticated workspace set `NUXT_DEMO_MODE=false` and set `NUXT_OPERATOR_KEY` to a generated secret of at least 32 characters. Set `NUXT_SECURE_COOKIES=true` on HTTPS. Use a TLS reverse proxy for public installations and back up the PostgreSQL volume or managed instance. Camera scanning requires HTTPS or localhost. A blank installation starts with zero inventory. Add a location and register the first container through the UI.

## Run the tests

Use Node.js 24 or newer.

```bash
npm ci
npm run typecheck
npm run lint
npm test
```

Run HTTP and browser tests against a **disposable seeded** workspace with demo mode off and secure cookies off for local HTTP. Set `RL_TEST_KEY` to the configured key and optionally `RL_BASE_URL` to override the default URL.

```bash
npx playwright install chromium
export RL_TEST_KEY
npm run test:api
npm run test:e2e
npm run screenshots
```

The integration test submits two simultaneous returns through the real HTTP API. It checks the single successful commit, the losing request’s conflict, and an idempotent replay. The browser suite covers Turkish mobile layout, accessible navigation, QR image upload, a simulated camera scan, and a return at a second café.

## GitHub environments

The GitHub Actions workflow verifies `main`, `dev`, and `test` independently. The matching GitHub Environment records the verified commit after unit, API, and browser tests pass. The run includes a Docker image archive. Public hosting requires a Node runtime and PostgreSQL.

## Dashboard image

The dashboard photograph was created with OpenAI's built-in image generation tool and saved as [`public/images/reusable-containers.webp`](public/images/reusable-containers.webp). DM Sans is self-hosted under the [SIL Open Font License](public/fonts/DM-Sans-LICENSE.txt).

<details>
<summary>Image generation prompt</summary>

> A refined wide landscape hero image for ReturnLoop, a modern reusable-container inventory dashboard. Single editorial still-life studio photograph, 3:2 landscape. On the far right 60% of the frame, two realistic reusable café takeout lunch boxes, one bottom container of rich muted indigo recycled speckled rigid plastic, the slightly tilted lid and top container pale lavender, soft rectangular rounded corners, matte and subtly tactile. Position the entire product stack in the middle-right, daylight grazing from top right giving a soft cast shadow. On the far left, the studio backdrop is completely empty dark very deep plum / ink-indigo (#251d40, neutral and restrained), with the same color sweeping across to a subtly lighter upper right. Keep packaging plausibly reusable, minimal industrial design, photo only. Crop safe top and bottom, strong studio composition, no people, food, text, words, QR codes, brands, decorations, or watermarks.

</details>

## Roadmap

- Add individual operator accounts and an audit identity for each movement.
- Generate batch labels and export date-filtered movement reports.

## License

[MIT](LICENSE)
