import express from "express";
import * as Y from "yjs";
import yauzl from "yauzl";
import yazl from "yazl";
import { createHash, randomUUID } from "node:crypto";
import { allow } from "./shared.mjs";

const MB = 1024 * 1024;
function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(Error(message), { status });
}
function pathOK(path) {
  return (
    path &&
    path.length <= 120 &&
    !/[\\:*?"<>|\x00-\x1f]/.test(path) &&
    path
      .split("/")
      .every(
        (p) =>
          p &&
          !/[ .]$/.test(p) &&
          !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p),
      )
  );
}
const excluded =
  /(^|\/)(\.git|node_modules|__MACOSX|\.DS_Store|\.venv|__pycache__|\.ssh|\.aws|\.npmrc|\.pypirc|\.env(?:\..*)?|resend\.env|client_secret.*\.json|credentials\.json|id_rsa|id_ed25519|[^/]+\.(pem|p12|key|pfx))($|\/)/i;
const credential =
  /(?:-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|github_pat_[a-zA-Z0-9_]{30,}|gh[pousr]_[a-zA-Z0-9]{30,}|GOCSPX-[\w-]{20,})/;
async function collect(stream, max) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of stream) {
    bytes += chunk.length;
    check(bytes <= max, "Project exceeds the size limit.", 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
export async function unpack(buffer, github = false) {
  check(
    Buffer.isBuffer(buffer) && buffer.length > 0 && buffer.length <= 8 * MB,
    "Select a ZIP up to 8 MiB.",
  );
  let zip;
  try {
    zip = await yauzl.fromBufferPromise(buffer, { strictFileNames: true });
    check(zip.entryCount <= 3000, "Too many archive entries.");
    const files = [],
      folders = [],
      skipped = [],
      seen = new Set(),
      parents = new Set();
    let bytes = 0;
    for await (const entry of zip.eachEntry()) {
      const dir = entry.fileName.endsWith("/");
      let path = entry.fileName.replace(/\/$/, "");
      if (github) {
        if (!path.includes("/") && dir) continue;
        check(path.includes("/"), "Unexpected GitHub archive.");
        path = path.slice(path.indexOf("/") + 1);
      }
      const mode = entry.externalFileAttributes >>> 28;
      if (
        excluded.test(path) ||
        !pathOK(path) ||
        mode === 10 ||
        entry.isEncrypted() ||
        entry.uncompressedSize > 256 * 1024
      ) {
        skipped.push(path);
        continue;
      }
      const key = path.toLowerCase();
      check(
        !seen.has(key) && (!parents.has(key) || dir),
        "Duplicate or conflicting path: " + path,
      );
      const parts = key.split("/");
      parts.pop();
      while (parts.length) {
        const parent = parts.join("/");
        check(
          !seen.has(parent) || folders.some((f) => f.toLowerCase() === parent),
          "Conflicting paths in archive.",
        );
        parents.add(parent);
        parts.pop();
      }
      seen.add(key);
      if (dir) {
        folders.push(path);
        continue;
      }
      bytes += entry.uncompressedSize;
      check(bytes <= 2 * MB, "Import up to 2 MiB of uncompressed source.", 413);
      const data = await collect(
        await zip.openReadStreamPromise(entry),
        entry.uncompressedSize,
      );
      let text;
      try {
        text = new TextDecoder("utf-8", {
          fatal: true,
          ignoreBOM: true,
        }).decode(data);
      } catch {
        skipped.push(path);
        continue;
      }
      if (text.includes("\0") || credential.test(text)) {
        skipped.push(path);
        continue;
      }
      files.push({ path, text });
      check(files.length <= 200, "Import up to 200 text files.");
    }
    check(files.length, "No supported UTF-8 text files found.");
    return {
      files,
      folders: folders.filter((f) => !parents.has(f.toLowerCase())),
      skipped,
    };
  } catch (e) {
    if (e.status) throw e;
    check(false, "Invalid ZIP. Use a standard ZIP with relative file paths.");
  } finally {
    zip?.close();
  }
}
export async function pack(project) {
  const zip = new yazl.ZipFile();
  const skipped = [];
  let bytes = 0,
    count = 0;
  for (const { path, text } of project.files) {
    if (!pathOK(path) || excluded.test(path) || credential.test(text)) {
      skipped.push(path);
      continue;
    }
    bytes += Buffer.byteLength(text);
    check(
      bytes <= 16 * MB && ++count <= 2000,
      "Export up to 16 MiB and 2,000 files.",
    );
    zip.addBuffer(Buffer.from(text), path);
  }
  check(count, "No exportable files found.");
  for (const dir of project.folders)
    if (pathOK(dir) && !excluded.test(dir)) zip.addEmptyDirectory(dir + "/");
  zip.end();
  return { data: await collect(zip.outputStream, 18 * MB), skipped };
}
function repoName(s) {
  const repo = String(s || "")
    .trim()
    .replace(/^https:\/\/github\.com\//i, "")
    .replace(/\/$/, "")
    .replace(/\.git$/i, "");
  check(
    /^[\w-]{1,39}\/[\w.-]{1,100}$/.test(repo) &&
      !/^\.{1,2}$/.test(repo.split("/")[1]),
    "Enter a GitHub repository as owner/name.",
  );
  return repo;
}
const digest = (s) => createHash("sha256").update(s).digest("hex");
function github(repo, token) {
  check(
    !token || (typeof token === "string" && /^[\w-]{10,300}$/.test(token)),
    "Check your GitHub access token.",
  );
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "CodeCollab",
    ...(token ? { Authorization: "Bearer " + token } : {}),
  };
  return async (path, body, archive = false) => {
    try {
      const response = await fetch(
        "https://api.github.com/repos/" + repo + path,
        {
          headers: body
            ? { ...headers, "Content-Type": "application/json" }
            : headers,
          redirect: "manual",
          signal: AbortSignal.timeout(20000),
          ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
        },
      );
      if (archive && response.status === 302) {
        const url = new URL(response.headers.get("location"));
        check(
          url.origin === "https://codeload.github.com",
          "Unexpected download host.",
        );
        const download = await fetch(url, {
          redirect: "error",
          signal: AbortSignal.timeout(30000),
        });
        check(download.ok, "GitHub download failed. Check repository access.");
        return await collect(download.body, 8 * MB);
      }
      check(
        response.ok,
        response.status === 404
          ? "Repository or branch not found. Check the name and token access."
          : response.status === 409
            ? "Use a repository with at least one commit."
            : response.status === 422
              ? "GitHub rejected the change. Review the branch and selected files."
              : "GitHub request failed (" +
                response.status +
                "). Check permissions and request limits.",
      );
      return JSON.parse((await collect(response.body, 6 * MB)).toString());
    } catch (e) {
      if (e.status) throw e;
      check(
        false,
        "Unable to reach GitHub. Check the repository before retrying.",
        502,
      );
    }
  };
}
export async function reviewProject(project, params, push = false) {
  const repo = repoName(params.repo);
  const api = github(repo, params.githubToken);
  const metadata = await api("");
  const branch = metadata.default_branch;
  const base = await api("/commits/" + encodeURIComponent(branch));
  const tree = await api("/git/trees/" + base.commit.tree.sha + "?recursive=1");
  check(!tree.truncated, "This repository is too large to review safely.");
  const remote = new Map(tree.tree.map((item) => [item.path, item]));
  const files = [],
    skipped = [];
  let size = 0;
  for (const { path, text } of project.files) {
    const existing = remote.get(path);
    if (
      !pathOK(path) ||
      excluded.test(path) ||
      credential.test(text) ||
      /^\.github\/workflows\//i.test(path) ||
      (existing && !["100644", "100755"].includes(existing.mode)) ||
      path
        .split("/")
        .slice(0, -1)
        .some((_, i) => {
          const item = remote.get(
            path
              .split("/")
              .slice(0, i + 1)
              .join("/"),
          );
          return item && item.type !== "tree";
        })
    ) {
      skipped.push(path);
      continue;
    }
    const bytes = Buffer.byteLength(text);
    const sha = createHash("sha1")
      .update("blob " + bytes + "\0")
      .update(text)
      .digest("hex");
    if (existing?.sha === sha) continue;
    size += bytes;
    check(
      size <= 2 * MB && files.length < 200,
      "Review up to 200 changed files and 2 MiB of text.",
    );
    files.push({
      path,
      text,
      mode: existing?.mode || "100644",
      change: existing ? "Modified" : "Added",
    });
  }
  const revision = digest(
    JSON.stringify([
      repo,
      metadata.id,
      metadata.private,
      branch,
      base.sha,
      files,
    ]),
  );
  if (!push)
    return {
      repo,
      branch,
      base: base.sha,
      files,
      skipped,
      revision,
      private: !!metadata.private,
    };
  check(
    params.githubToken,
    "A GitHub token with Contents write access is required.",
  );
  check(
    revision === params.revision,
    "The workspace or branch changed. Review again.",
    409,
  );
  const message = String(params.message || "").trim();
  check(
    message && message.length <= 200,
    "Enter a commit message up to 200 characters.",
  );
  const selected = files.filter(
    (f) => Array.isArray(params.paths) && params.paths.includes(f.path),
  );
  check(
    selected.length && selected.length === params.paths.length,
    "Select files from the review.",
  );
  const next = await api("/git/trees", {
    base_tree: base.commit.tree.sha,
    tree: selected.map((f) => ({
      path: f.path,
      type: "blob",
      mode: f.mode,
      content: f.text,
    })),
  });
  const commit = await api("/git/commits", {
    message,
    tree: next.sha,
    parents: [base.sha],
  });
  const name = "codecollab/" + randomUUID().slice(0, 12);
  await api("/git/refs", { ref: "refs/heads/" + name, sha: commit.sha });
  return { name, url: "https://github.com/" + repo + "/tree/" + name };
}
export function projectRoutes(app, db, create) {
  app.use("/api/projects", async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    check(
      await allow("projects:" + req.uid, 20),
      "Too many project requests. Try again shortly.",
      429,
    );
    next();
  });
  app.post(
    "/api/projects/zip",
    express.raw({ type: "application/zip", limit: "8mb", inflate: false }),
    async (req, res) => {
      const project = await unpack(req.body);
      const workspace = await create(
        req.uid,
        String(req.query.name || "Imported project")
          .trim()
          .slice(0, 40) || "Imported project",
        false,
        project,
      );
      res.json({
        ...workspace,
        skipped: project.skipped,
        count: project.files.length,
      });
    },
  );
  app.post("/api/projects/github", async (req, res) => {
    const repo = repoName(req.body.repo);
    const project = await unpack(
      await github(repo, req.body.githubToken)("/zipball", null, true),
      true,
    );
    const workspace = await create(
      req.uid,
      repo.split("/")[1].slice(0, 40),
      false,
      { ...project, repo },
    );
    res.json({
      ...workspace,
      skipped: project.skipped,
      count: project.files.length,
    });
  });
  app.post("/api/projects/:key/:op", async (req, res) => {
    const { key, op } = req.params;
    check(
      ["download", "review", "push"].includes(op),
      "Unknown project operation.",
    );
    const row = await db.workspace.findFirst({
      where: { id: key, members: { some: { userId: req.uid } } },
    });
    check(row, "Workspace access required.", 403);
    check(
      op === "download" || row.body.owner === req.uid,
      "Only the owner can publish this workspace.",
      403,
    );
    const project = {
      folders: row.body.folders,
      files: row.body.files.map((f) => {
        const doc = new Y.Doc();
        Y.applyUpdate(doc, Buffer.from(f.state, "base64"));
        return { path: f.path, text: doc.getText("code").toString() };
      }),
    };
    if (op === "download") {
      const { data, skipped } = await pack(project);
      return res
        .set("X-Skipped-Files", String(skipped.length))
        .type("application/zip")
        .send(data);
    }
    res.json(await reviewProject(project, req.body, op === "push"));
  });
}
