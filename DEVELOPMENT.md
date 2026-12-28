# CodeCollab development guide

[Project overview](README.md) · [Azure deployment](DEPLOY.md)

## Local development

Use Node.js 22 and npm. A fresh checkout defaults to embedded PostgreSQL via PGlite. For separate services and an isolated executor, use [Docker Compose](#docker-compose).

## Start on Windows

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start
```

Open http://127.0.0.1:3001. After the initial setup, use just `npm.cmd start`. For UI development, leave the backend running and run `npm.cmd run dev` in another terminal. Vite proxies API requests and WebSockets. Rebuild to update the UI served by the backend.

## Optional local infrastructure

The optional Windows launcher supports standalone PostgreSQL and Redis. **npm.cmd start** reads the local .data/windows-standalone marker, starts missing database services, and launches a separate execution worker with automatic restart. Check http://127.0.0.1:3001/health/ready for ready=true and execution=queue. A fresh checkout without the marker or service URLs uses PGlite and inline workers.

The Windows services run under the current user and listen on loopback ports 55432 (PostgreSQL 17) and 56379 (Redis). Binaries, logs, data and random service credentials are in %LOCALAPPDATA%\CodeCollab\infra. These are shared by checkouts under that user. Keep the directory and .data/key private. Back up PostgreSQL and the signing key together. Do not copy a live database directory. Stopping the web application leaves these local database processes running.

For a new Windows installation, use PowerShell in the project root after npm ci. The installer uses the npm PostgreSQL binaries and a pinned, checksum-verified community Redis Windows build. Run it only when the portable services are stopped or absent.

1. Run **./infra/install-windows.ps1** and initialize the embedded app once if necessary.
2. Stop the app before running **node infra/migrate.mjs --windows**. It copies users, sessions, rooms, memberships, interview rooms and saved problems in one destination transaction, compares records, and creates the marker only after commit. It refuses a populated destination. The original embedded database is retained as a point-in-time backup. The two copies do not synchronize.
3. Run **npm.cmd start**. With explicit service URLs use **node server.mjs** and **npm.cmd run worker** in separate processes. Put REDIS_URL and CC_NAMESPACE on both. Keep DATABASE_URL and JWT_SECRET on API instances only. Use the same signing secret across replicas.

### Docker Compose

The Compose setup is independent of the native installation. Its database starts empty. It uses named volumes and private data and queue networks. The API and local test inbox are published on loopback. The execution container has CPU, memory and process limits, no database network, no Docker socket, and a read-only root filesystem.

```powershell
npm.cmd run compose:env
docker compose --env-file .env.compose up -d --build --wait
docker compose --env-file .env.compose ps
```

Generate the secrets file once and keep it private. The generated file selects port 3002. Retain it for subsequent starts. Do not regenerate credentials for an existing volume. Docker Engine is required to run the stack.

For everyday use, run `docker compose --env-file .env.compose stop` to stop the services and `docker compose --env-file .env.compose up -d --wait` to start them again. Add `--build` after source changes. Run `node infra/check-isolation.mjs` after startup to verify the executor configuration and its connection to the worker.

Open http://127.0.0.1:3002 after startup. To check the running Docker app in PowerShell, run the following from the project folder. The browser tests create test data in the selected database. Without CODECOLLAB_PORT they target the standalone app on port 3001.

```powershell
Invoke-RestMethod http://127.0.0.1:3002/health/ready
$env:CODECOLLAB_PORT = "3002"
npm.cmd run smoke
npm.cmd run smoke:accounts
npm.cmd run smoke:interview
npm.cmd run smoke:languages
Remove-Item Env:CODECOLLAB_PORT
```

### Queue and verification

- Redis handles Socket.IO Pub/Sub, shared rate counters, per-interview grading leases, a one-hour starter preview cache and a one-minute per-owner saved question cache. PostgreSQL remains authoritative. The API checks the database and a worker heartbeat at /health/ready. /health/live checks API liveness.
- The default limits are 300 API requests per IP per minute, 120 socket connection attempts per IP per minute, and 30 auth requests per IP per ten minutes. Each identity has 1,500 socket events, 30 execution requests and 120 graded cases per minute. Grading reserves the whole batch before starting. Behind a reverse proxy, review the trusted proxy configuration before relying on IP limits.
- MAX_PENDING_RUNS defaults to 64 across producers. Each identity can hold up to four queue slots across all sessions. WORKER_CONCURRENCY defaults to 3 per worker and 2 in Compose. Jobs have a 30-second start deadline, a 32-second result wait and one retry for infrastructure exceptions. Normal program errors are returned directly. The API never falls back to local execution during a Redis outage. Redis can hold source code, inputs and outputs in its queue, event streams and persistence files. Restrict access and use dedicated instances.
- Run **npm.cmd run test:concurrency** against the local Compose app on port 3002 (override with CODECOLLAB_PORT). This creates three test workspaces, verifies twelve concurrent requests and checks recovery after a time limit.
- In Compose, the queue worker passes jobs over a Unix socket to a separate executor with networking disabled. The executor receives no database, Redis or mail credentials. It runs at most two jobs concurrently and shares a 1 GiB memory limit, two CPUs and 128 processes across those jobs. Adding workers alone does not increase that capacity.
- Each job gets a fresh child process with a minimal environment, a 192 MiB V8 old-space limit and a 256 MiB limit per WebAssembly memory. These limits do not cap total process memory. Jobs share an executor container and OS user. Standalone development runs use child processes without the Compose isolation boundary.
- Production APIs require APP_URL, PostgreSQL, Redis and a random JWT_SECRET of at least 32 characters. External origins require HTTPS. Replace local Mailpit and Resend test senders before external deployment. Configure the reverse proxy to preserve the browser Origin and route WebSocket upgrades. Keep the local stack on loopback until TLS, trusted proxy settings, backups, monitoring and isolation for mutually untrusted jobs have been reviewed.
- Password hashing runs at most two operations at a time with up to six queued per API process. Expired sessions and pending registrations are removed on startup and hourly. Each account can make 20 combined workspace creation, interview creation, profile and deletion requests per minute. Saving library problems has a separate 20-per-minute limit.
- Run **npm.cmd run test:infra** to create a temporary PostgreSQL database and a unique Redis key namespace. The test uses two API instances and a worker, checks cross-server edits and queue results, applies distributed limits and stops and restarts the test worker. On other systems, set TEST_DATABASE_URL for a test role with database creation privileges and TEST_REDIS_URL. Never use production endpoints for integration tests.

## Account setup

Open http://127.0.0.1:3002 for the Compose app and http://127.0.0.1:8025 for Mailpit. Use the same app address for registration and email links. Local mail stays in this shared development inbox. Anyone with access to it can read reset links. Use disposable accounts and keep the inbox private.

- Email registration requires a six-digit code within ten minutes. Each code allows five attempts. Request a new code after one minute. Google uses its own verified sign-in. Open your avatar to change your name, color or profile photo (JPG, PNG or WebP up to 5 MB), sign out or delete your account.
- Choose **Forgot password?** at sign-in. Only the latest reset link works, for 30 minutes. Changing your password signs out all sessions. Password resets allow three sends and signup codes allow four sends per address every 15 minutes.
- Deletion requires typing DELETE and entering your password. Social accounts require signing in within five minutes. Owned workspaces, hosted interviews and saved problems are deleted. Candidate interviews are closed and relabeled. Shared chat, code and reports may retain contributions.
- Run **npm.cmd run smoke:recovery** with Edge and the default Compose inbox to test verification, profile changes, password reset and deletion with a disposable account.

### Enable Google sign-in

In Google Cloud, configure the OAuth consent screen and create a **Web application** OAuth client. Add the exact redirect URI **http://127.0.0.1:3002/api/google/callback** for local Compose. Add your test users if the application is in testing. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to the existing private .env.compose file. Restart the API with **docker compose --env-file .env.compose up -d --wait api**. Use http://127.0.0.1:3002 consistently so the callback receives the sign-in cookie. The button appears when configured. Existing email accounts are never automatically linked to Google.

### Deliver real email

Set APP_URL to the application origin without a trailing slash, SMTP_URL to a provider SMTP connection URL with encoded credentials and MAIL_FROM to a verified sender. Use HTTPS for a public origin and update the Google redirect URI to match. Restart the API after changes. The default Mailpit capture is for local development only. Keep credentials out of source control and browser code.

## Optional services

Set environment variables in the shell before starting the server. Explicit service URLs override the local Windows launcher.

| Variable | Effect |
| --- | --- |
| DATABASE_URL | PostgreSQL connection string. Prisma uses the PostgreSQL adapter and initializes tables automatically. Use a dedicated database. Existing rooms from the previous PostgreSQL backend are imported into the membership model. Local PGlite data is separate. |
| GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, APP_URL | Set all three for GitHub sign-in. Register a GitHub OAuth app with callback URL http://127.0.0.1:3001/api/github/callback and set APP_URL to http://127.0.0.1:3001 without a trailing slash. Use your actual HTTPS origin for hosted deployments. Keep the secret on the server. |
| REDIS_URL | Redis connection string for the Socket.IO adapter and BullMQ execution queue. Run a separate worker process whenever this URL is set. |
| JWT_SECRET | A shared private signing secret for multiple instances. Use the same PostgreSQL database and Redis for every instance. |
| DOCKER_RUNNER | Set to 1 after installing Docker and running `docker pull python:3.12-alpine`. Open a .py file to run Python with network disabled, read-only filesystem, process and memory limits and a timeout. |

## Verification

Browser and concurrency tests create disposable accounts and require the local Mailpit configuration on port 8025. They refuse to register against an external sender.

Run `node ui-smoke.mjs` against the local test app to check desktop, tablet and phone layouts. The landing preview uses built-in examples. Workspace pins are saved for the current account in this browser. Press `/` on the workspace dashboard to search, then Enter to open a single match.

`npm.cmd test` starts a temporary backend and checks role enforcement, concurrent insertions, reconnect merging, checkpoint recovery and execution limits. GitHub Actions builds and runs these checks on push and pull request.

With the production build running locally and Edge installed, `npm.cmd run smoke` opens three isolated browser sessions, checks editing, execution, chat and offline recovery, and saves desktop and phone screenshots. It creates test workspaces on the running server.

Run **npm.cmd run smoke:accounts** for the Edge account, membership and dashboard checks. This creates random test users and workspaces on the running server.
