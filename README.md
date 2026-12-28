# CodeCollab

CodeCollab is a real-time collaborative IDE and technical interview platform. Teams can edit a project together, run code, and restore checkpoints. Interviewers can prepare a problem privately, then release it to a candidate and follow their work as they type.

[Deployment guide](DEPLOY.md) · [Development guide](DEVELOPMENT.md) · [CI checks](https://github.com/amrinXanc/CodeCollab/actions/workflows/check.yml)

**Azure demo (on demand)** · [code-collab.eastasia.cloudapp.azure.com](https://code-collab.eastasia.cloudapp.azure.com) is available when the VM is running. Sign in with Google to try it. You can also [run CodeCollab locally](DEVELOPMENT.md#local-development).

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

## Import and share projects

Choose **Import project** on the Collab dashboard. A ZIP file or a GitHub repository URL creates a separate workspace. GitHub imports use the default branch of an existing repository. Public imports need no token. The summary lists skipped entries.

- Imports support up to 8 MiB compressed, 3,000 archive entries, 200 UTF-8 files, 256 KiB per file and 2 MiB of source. Keep binary assets separately. Dependency folders, symbolic links, common credential files and some token patterns are excluded. Check for other secrets before sharing.
- In the editor, open **Project tools** beside the workspace name. Any member can download a ZIP of synced text files and empty directories. Exports are limited to 16 MiB and 2,000 files. Chat, checkpoints, permissions and Git history stay out of the ZIP.
- Owners can select **GitHub** and **Review changes**. Expand each file to read its contents. Select additions or modifications, enter a commit message and confirm. Each push creates a fresh codecollab/ branch from the reviewed default branch. Merge it on GitHub when ready. Remote deletions and workflow updates are excluded. A rename publishes the new path only. Existing GitHub Actions may run on new branches.
- Use a fine-grained token restricted to the target repository. Contents read access is sufficient for private imports. Publishing requires Contents write access. Enter it in the app over HTTPS. It passes through the API for the request and is never saved to the workspace. Signing in with GitHub is separate.
- With Docker running, use **node project-smoke.mjs** to check the ZIP round trip and a simulated publish in Edge. No live pushes occur in this test.

## Try a pair-programming session

1. Choose **Sign in** or **Create account**. Open Algorithm Lab for starter files and a labeled sample discussion. Click the CodeCollab logo in the editor to return to the dashboard. Use the avatar menu to edit your profile and sign out.
2. Click **Invite**, choose Editor or Viewer and copy the link. Share it with a teammate. To test both roles yourself, open the link in a private browser window and sign in with another account.
3. Edit the same line in both windows. Disconnect one window briefly and type in both. Leave it open until it reconnects. Pending local edits live in browser memory and will be lost if you refresh while disconnected.
4. Press **Ctrl+Enter** to run the active source file. Output is private to each browser. **Ctrl+S** saves a named-by-author checkpoint. Open History to restore it for everyone. Restore automatically captures the current content first.
5. Use paths such as `src/arrays/example.js` to create files in nested folders. The right panel contains group chat and a shared drawing canvas. The session timer is local to your window.

## Interview mode

Choose **Interview** on the dashboard. Each interview has its own access link and session history, separate from collaboration projects.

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

## Development and testing

The [development guide](DEVELOPMENT.md) covers Node.js setup, Docker Compose, sign-in, email verification and browser tests. GitHub Actions builds the app and checks permissions, real-time editing, execution limits and the Azure configuration on pushes and pull requests.

Future work includes load testing simultaneous interviews and measuring queue latency by language. No scalability numbers have been established.
