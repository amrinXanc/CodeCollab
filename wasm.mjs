import { once } from "node:events";
import { readFileSync } from "node:fs";
import { WASI } from "@runno/wasi";
import { fetchWASIFS } from "@runno/sandbox";
const { lang, source, stdin, project } = await once(process, "message").then(
  ([data]) => data,
);
const start = Date.now();
const asset = (name) =>
  new URL("./langs/" + name, import.meta.resolve("@runno/sandbox"));
const archives = {
  python: "python-3.11.3",
  ruby: "ruby-3.2.0",
  c: "clang-fs",
  cpp: "clang-fs",
};
let output = "",
  offset = 0,
  stderr = "";
const write = (s) => {
  output += s;
  if (output.length > 32000) throw Error("Output limit reached");
};
async function main() {
  const fs =
    lang === "sql"
      ? {}
      : await fetchWASIFS(asset(archives[lang] + ".tar.gz").href);
  const path = project ? "/workspace/" + project.entry : "/main." + lang;
  const now = new Date();
  function mount(path, content) {
    fs[path] = {
      path,
      mode: "string",
      content,
      timestamps: { access: now, change: now, modification: now },
    };
  }
  if (project) {
    for (const f of project.files) {
      // The SQLite WASI shell needs absolute virtual paths for nested scripts.
      const text =
        lang === "sql"
          ? f.text.replace(/^(\.read[ \t]+["']?)(?:\.\/)?(?=[^\s/"'])/gm, "$1/")
          : f.text;
      mount((lang === "sql" ? "/" : "/workspace/") + f.path, text);
      if (lang === "sql" && f.path === project.entry) mount("/__entry", text);
    }
  } else mount(path, source);
  async function invoke(
    name,
    args,
    bytes = readFileSync(asset(name + ".wasm")),
  ) {
    const result = await WASI.start(
      new Response(bytes, { headers: { "Content-Type": "application/wasm" } }),
      {
        fs,
        args: [name, ...args],
        env:
          project && lang === "python"
            ? {
                PYTHONPATH:
                  "/workspace:" + path.slice(0, path.lastIndexOf("/")),
              }
            : {},
        stdout: write,
        stderr: (s) => {
          write(s);
          stderr += s;
        },
        stdin: (n) => {
          if (offset >= stdin.length) return null;
          const s = stdin.slice(offset, offset + n);
          offset += s.length;
          return s;
        },
      },
    );
    Object.assign(fs, result.fs);
    if (result.exitCode)
      throw Error(name + " exited with code " + result.exitCode);
  }
  if (lang === "python")
    return invoke(
      archives.python,
      project
        ? [
            "-c",
            "import os,sys,runpy; os.chdir('/workspace'); sys.argv.pop(0); sys.path[0]=os.path.dirname(sys.argv[0]); runpy.run_path(sys.argv[0],run_name='__main__')",
            path,
          ]
        : [path],
    );
  if (lang === "ruby")
    return invoke(archives.ruby, [
      "-r",
      "/ruby-3.2.0/.rubyopts.rb",
      ...(project
        ? [
            "-C/workspace",
            "-I/workspace",
            "-I" + path.slice(0, path.lastIndexOf("/")),
          ]
        : []),
      path,
    ]);
  if (lang === "sql") {
    await invoke("sqlite", [
      "-batch",
      "-cmd",
      ".read " + (project ? "/__entry" : path),
    ]);
    if (stderr) throw Error("SQL execution failed");
    return;
  }
  const cpp = lang === "cpp";
  const units = project ? project.units.map((p) => "/workspace/" + p) : [path];
  const objects = [];
  for (const unit of units) {
    const object = "/unit" + objects.length + ".o";
    objects.push(object);
    await invoke("clang", [
      "-cc1",
      "-triple",
      "wasm32-unknown-wasi",
      "-emit-obj",
      "-isysroot",
      "/sys",
      ...(project ? ["-I", "/workspace", "-I", "/workspace/include"] : []),
      ...(cpp ? ["-internal-isystem", "/sys/include/c++/v1"] : []),
      "-internal-isystem",
      "/sys/include",
      "-internal-isystem",
      "/sys/lib/clang/8.0.1/include",
      "-ferror-limit",
      "4",
      "-x",
      cpp ? "c++" : "c",
      "-o",
      object,
      unit,
    ]);
  }
  await invoke("wasm-ld", [
    "--no-threads",
    "--export-dynamic",
    "-z",
    "stack-size=1048576",
    "-L/sys/lib/wasm32-wasi",
    "/sys/lib/wasm32-wasi/crt1.o",
    ...objects,
    "-lc",
    ...(cpp ? ["-lc++", "-lc++abi"] : []),
    "-o",
    "/main.wasm",
  ]);
  await invoke("program", [], fs["/main.wasm"].content);
}
let error;
try {
  await main();
} catch (e) {
  error = e.message;
}
process.send({
  output: output.slice(0, 32000),
  error: error?.slice(0, 2000),
  ms: Date.now() - start,
});
