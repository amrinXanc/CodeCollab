# CodeCollab

CodeCollab is a real-time collaborative IDE and technical interview platform. Teams can edit a project together, run code, and restore checkpoints. Interviewers can prepare a problem privately, then release it to a candidate and follow their work as they type.

[Open the Azure demo](https://code-collab.eastasia.cloudapp.azure.com) · [Deployment guide](DEPLOY.md) · [Run locally](#start-on-windows) · [CI checks](https://github.com/amrinXanc/CodeCollab/actions/workflows/check.yml)

The demo uses Google sign-in and may be offline when the student VM is stopped. To try collaboration, create a room, share the invitation with a friend, and edit the same file in two browsers.

## Two ways to work

| Mode | What participants can do |
| --- | --- |
| [Collaboration](#try-a-pair-programming-session) | Share a project tree, edit with live cursors, run files by extension, chat and sketch on a whiteboard. |
| [Interview](#interview-mode) | Choose a bank problem or write one with custom tests. Candidates see released instructions and visible tests. Interviewers can inspect hidden results and adjust the timer. |

## Azure deployment

```mermaid
flowchart LR
    Browser["React + Monaco + Yjs"] <-->|HTTPS / WSS| Edge
    subgraph VM["Azure VM · Ubuntu 24.04 · Docker Compose"]
        Edge[Caddy] <--> API["Express + Socket.IO"]
        API <-->|BullMQ| Redis[(Redis)]
        Redis <--> Worker
        Worker <-->|Unix socket| Executor["Executor · no network"]
    end
    API <-->|Prisma over TLS| DB[(Azure Database for PostgreSQL)]
```

The API saves workspaces and interview state in managed PostgreSQL. Redis queues runs for a worker that sends code to a network-disabled executor. The demo runs one job at a time on a 1 GiB VM. The executor shares the host with the API, so use trusted participants and avoid sensitive code.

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

## Import and share projects

Choose **Import project** on the Collab dashboard. A ZIP file or a GitHub repository URL creates a separate workspace. GitHub imports use the default branch of an existing repository. Public imports need no token. The summary lists skipped entries.

- Imports support up to 8 MiB compressed, 3,000 archive entries, 200 UTF-8 files, 256 KiB per file and 2 MiB of source. Keep binary assets separately. Dependency folders, symbolic links, common credential files and some token patterns are excluded. Check for other secrets before sharing.
- In the editor, open **Project tools** beside the workspace name. Any member can download a ZIP of synced text files and empty directories. Exports are limited to 16 MiB and 2,000 files. Chat, checkpoints, permissions and Git history stay out of the ZIP.
- Owners can select **GitHub** and **Review changes**. Expand each file to read its contents. Select additions or modifications, enter a commit message and confirm. Each push creates a fresh codecollab/ branch from the reviewed default branch. Merge it on GitHub when ready. Remote deletions and workflow updates are excluded. A rename publishes the new path only. Existing GitHub Actions may run on new branches.
- Use a fine-grained token restricted to the target repository. Contents read access is sufficient for private imports. Publishing requires Contents write access. Enter it in the app over HTTPS or on localhost. It passes through the API for the request and is never saved to the workspace. Signing in with GitHub is separate.
- With Docker running, use **node project-smoke.mjs** to check the ZIP round trip and a simulated publish in Edge. No live pushes occur in this test.

## Try a pair-programming session

1. Choose **Sign in** or **Create account**. Open Algorithm Lab for starter files and a labeled sample discussion. Click the CodeCollab logo in the editor to return to the dashboard. Use the avatar menu to edit your profile and sign out.
2. Click **Invite**, choose Editor or Viewer and copy the link. Paste it into an InPrivate window on the same computer. A regular tab shares the original owner's identity. The default server listens only on loopback.
3. Edit the same line in both windows. Disconnect one window briefly and type in both. Leave it open until it reconnects. Pending local edits live in browser memory and will be lost if you refresh while disconnected.
4. Press **Ctrl+Enter** to run the active source file. Output is private to each browser. **Ctrl+S** saves a named-by-author checkpoint. Open History to restore it for everyone. Restore automatically captures the current content first.
5. Use paths such as `src/arrays/example.js` to create files in nested folders. The right panel contains group chat and a shared drawing canvas. The session timer is local to your window.

## Interview mode

Collab and Interview are separate modes on the dashboard. Open http://127.0.0.1:3001/#interviews to start directly. Collaboration projects, chat, files and their access links stay separate from interviews. Legacy workspace interview files remain in their original workspaces. Legacy round metadata is retained in storage but is not converted into new reports.

1. Select **New interview**. The creator is the interviewer. Select an editable library problem or **Custom problem**. Enter the prompt, test inputs, expected outputs, visibility, permitted languages and a duration of 1 to 180 minutes. Use **Save draft** for this room or **Save to library** for reuse. The 18 built-in problems have two visible examples and three randomized hidden cases. Search by title or description, combine topic and difficulty filters, or select **My saved** for your own library. SQLite problems use space-separated integer inputs to populate scores(points).
2. Use **Invite candidate**. One identity can claim the link. Use a separate browser profile or InPrivate window on the same computer for a local demonstration. The candidate must sign in before claiming the invitation. The default loopback address is only accessible on this computer.
3. The candidate waits until **Release to candidate**. Only the interviewer receives draft details. Preview shows the prompt and visible examples. Each timer starts when the question has been released and the candidate is in the room. Reconnecting does not pause or reset it.
4. The candidate writes code and selects from allowed languages. **Run examples** and **Submit** run the saved code against all tests. Only visible case details reach the candidate. Submitting also shows a total score. The Input tab handles custom data. Interview grading supports JavaScript, TypeScript, Python, C, C++, Ruby and SQLite. Java remains available in Collab only because its current browser runner cannot grade private tests on the server.
5. The interviewer sees live code, per-case inputs, expected and actual outputs, and errors. **Run all tests** independently checks the saved solution. Send a hint, add five minutes, subtract one minute, or save private notes and a rating. Changes to notes require **Save notes**. Timing out closes editing and submissions. No automatic submission occurs.
6. **Next question** takes the candidate back to the waiting room. **Finish** shows an interviewer-only report and a separate completion screen. The database keeps up to 12 questions per interview, 12 test cases per question and the latest 20 executions per question with code snapshots. Test output uses trimmed string comparison. Execution timeouts can skip remaining cases.

The private report shows the number of solved questions, time in active rounds, submissions, hints and the mean of nonzero ratings. A full pass on any submission solves the question. Practice runs and interviewer checks do not affect scores. Time to first full pass uses the submission time. Each round retains aggregate statistics beyond the 20 most recent snapshots. Older sessions can only be summarized from the snapshots that remain.

Run **npm.cmd run smoke:interview** against the running server to verify two-browser release, grading, hint, feedback, timer extension and report privacy. The test creates test accounts and a local interview. Treat this as a development environment and use trusted code.

## Running programs

Click **New file** and type a path such as **src/answer.py** or **Hello.java**. The extension controls highlighting and execution, including after renames. The optional language dropdown suggests a file name and enables starter code. Clear the checkbox to start blank. **Run code** (Ctrl+Enter) executes the active file. **Run project** (Ctrl+Shift+Enter) opens a separate entry-file picker in Collab Mode. Owners and editors can run projects.

| Extensions | Runtime |
| --- | --- |
| .py | Python 3.11 in WebAssembly by default, optional Docker override |
| .java | Browser worker running javac and TeaVM. Use a recent browser with WasmGC and a class with public static void main(String[] args). TeaVM supports a subset of Java libraries. |
| .js, .ts | QuickJS, with TypeScript transpilation and no type checking |
| .c, .cpp, .cc, .cxx, .C | Clang and WASI with bundled standard headers |
| .rb | Ruby 3.2 |
| .sql | SQLite with a fresh database per run |

Use **Input** before running to supply standard input. JavaScript and TypeScript receive a global string named stdin. Input is per file and local to this tab. Compilers and interpreters are bundled locally. No external execution service is needed. Project imports use workspace files only. External package installation is unavailable. Server WebAssembly workers have a 10 second deadline, including compilation. Java has a 20 second browser deadline. These limits are intended for small exercises.

Run **npm.cmd run smoke:languages** against the running server to exercise all eight languages and Python and Java input in Edge.

### Multi-file projects

Open **Run project**, choose the entry file, add input if needed and click **Start project**. The browser remembers your entry and C/C++ link selections per workspace. The API reads synced files together, so the next run includes other editors' saved changes. Output identifies the entry file. Each run starts in a fresh environment. Changes to files from inside the program are temporary.

| Entry language | How to use other files |
| --- | --- |
| JavaScript or TypeScript | Use relative imports or static require calls. Supported modules include local JS, TS, JSON and index files. |
| Python | Use imports from the entry folder or project root. The working directory is the project root. Multi-file Python uses WebAssembly even if the optional single-file Docker override is enabled. |
| Ruby | Use require_relative for adjacent scripts. The working directory is the project root. |
| C or C++ | Include headers from the source directory, project root or include folder. Choose up to seven additional sources of the same language to link. Leave other main functions unchecked. |
| SQLite | Use **.read db/schema.sql** on its own line. Paths start at the project root. |

Projects include at most 200 relevant files and 512 KiB of text. The entry file retains the 64,000-character limit. Java and interview grading remain single-file. Run **node multifile-smoke.mjs** with Docker and Edge to verify seven runtimes, editor updates and viewer restrictions in a disposable test workspace.

## Implementation

- The browser binds one Y.Text per file to Monaco. Edits travel as binary Yjs updates. On reconnect, a fresh server snapshot merges into the live document and pending updates are replayed. Cursor coordinates are ephemeral. File operations and chat are server events.
- Registration uses scrypt password hashes with per-user salts. An HTTP-only cookie carries a signed seven-day session identifier. Signing out revokes the session and disconnects its active sockets. Email verification and password recovery require mail delivery. All room connections require a signed-in account and either membership or a valid invitation. Treat invite links as private.
- The dashboard lists recently opened, owned and shared workspaces. Owners can rename or delete a workspace and manage access. Changing a role or removing a member replaces both invite links and returns open editors to the dashboard. Anyone with a current invitation can join. Treat links as private.
- Prisma uses embedded PostgreSQL (PGlite) in .data/postgres by default. Run only one server per embedded database. On the first start, legacy .data/*.json workspaces are copied into the database. The originals are retained as backups. Back up the database and signing key before changing the deployment. Memberships, users and sessions have separate tables. Files, folders, chat, checkpoints and drawings live in the workspace JSONB document. Each edit locks and rewrites that row. Each room keeps 200 messages, 500 strokes and up to 30 checkpoints per file.
- JavaScript runs as a single synchronous script inside QuickJS WebAssembly in a child process. Project mode bundles relative imports with esbuild using the in-memory workspace. Node packages and host files are unavailable. The runner sets a 32 MiB VM limit, a 1.5 second interrupt and a 4.5 second worker deadline. The sample output comes from executing the unchanged example when the example is first opened.
- For workloads from mutually untrusted users, move execution onto dedicated infrastructure and review per-job isolation, quotas and monitoring.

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

## Verification and next milestones

Browser and concurrency tests create disposable accounts and require the local Mailpit configuration on port 8025. They refuse to register against an external sender.

Run `node ui-smoke.mjs` against the local test app to check desktop, tablet and phone layouts. The landing preview uses built-in examples. Workspace pins are saved for the current account in this browser. Press `/` on the workspace dashboard to search, then Enter to open a single match.

`npm.cmd test` starts a temporary backend and checks role enforcement, concurrent insertions, reconnect merging, checkpoint recovery and execution limits. GitHub Actions builds and runs these checks on push and pull request.

With the production build running locally and Edge installed, `npm.cmd run smoke` opens three isolated browser sessions, checks editing, execution, chat and offline recovery, and saves desktop and phone screenshots. It creates test workspaces on the running server.

Run **npm.cmd run smoke:accounts** for the Edge account, membership and dashboard checks. This creates random test users and workspaces on the running server.

Future work includes load testing simultaneous interviews and measuring queue latency by language. No scalability numbers have been established.
