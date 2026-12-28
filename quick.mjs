import { once } from "node:events";
import { getQuickJS } from "quickjs-emscripten";
import { posix } from "node:path";
let { lang, source, stdin, project } = await once(process, "message").then(
  ([data]) => data,
);
async function bundle({ entry, files }) {
  const { build } = await import("esbuild");
  const sources = new Map(files.map((f) => [f.path, f.text]));
  const result = await build({
    entryPoints: ["workspace-entry"],
    write: false,
    bundle: true,
    format: "iife",
    platform: "neutral",
    target: "es2020",
    logLevel: "silent",
    tsconfigRaw: {},
    legalComments: "none",
    plugins: [
      {
        name: "workspace",
        setup(b) {
          // All resolutions terminate in this in-memory namespace, including errors.
          b.onResolve({ filter: /.*/ }, ({ path, importer, kind }) => {
            if (kind === "entry-point")
              return { path: entry, namespace: "workspace" };
            if (!/^\.\.?\//.test(path))
              return {
                errors: [
                  {
                    text:
                      "Use a relative workspace import. Packages are unavailable: " +
                      path,
                  },
                ],
              };
            const target = posix.join(posix.dirname(importer), path);
            const candidates = [
              target,
              ...[
                ".js",
                ".ts",
                ".mjs",
                ".cjs",
                ".json",
                "/index.js",
                "/index.ts",
              ].map((ext) => target + ext),
            ];
            if (target.endsWith(".js"))
              candidates.push(target.slice(0, -3) + ".ts");
            const match = candidates.find((p) => sources.has(p));
            if (!match)
              return {
                errors: [
                  { text: "Cannot resolve " + path + " from " + importer },
                ],
              };
            return { path: match, namespace: "workspace" };
          });
          b.onLoad({ filter: /.*/, namespace: "workspace" }, ({ path }) => ({
            contents: sources.get(path),
            loader: /\.ts$/i.test(path)
              ? "ts"
              : /\.json$/i.test(path)
                ? "json"
                : "js",
          }));
        },
      },
    ],
  });
  return result.outputFiles[0].text;
}
if (project) {
  try {
    source = await bundle(project);
  } catch (e) {
    const issue = e.errors?.[0],
      loc = issue?.location;
    const error =
      (loc ? loc.file + ":" + loc.line + " · " : "") +
      (issue?.text || "Project build failed");
    await new Promise((resolve) => process.send({ error }, resolve));
    process.exit(0);
  }
} else if (lang === "typescript") {
  const ts = (await import("typescript")).default;
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.ESNext,
    },
    reportDiagnostics: true,
  });
  const issue = compiled.diagnostics.find(
    (d) => d.category === ts.DiagnosticCategory.Error,
  );
  if (issue) {
    await new Promise((resolve) =>
      process.send(
        {
          error: ts.flattenDiagnosticMessageText(issue.messageText, "\n"),
        },
        resolve,
      ),
    );
    process.exit(0);
  }
  source = compiled.outputText;
}
const vm = (await getQuickJS()).newContext();
vm.runtime.setMemoryLimit(32 * 1024 * 1024);
const start = Date.now();
vm.runtime.setInterruptHandler(() => Date.now() - start > 1500);
let output = "";
const log = vm.newFunction("log", (...args) => {
  if (output.length < 32000)
    output += (args.map((x) => vm.getString(x)).join(" ") + "\n").slice(
      0,
      32000 - output.length,
    );
});
vm.setProp(vm.global, "print", log);
log.dispose();
const input = vm.newString(stdin);
vm.setProp(vm.global, "stdin", input);
input.dispose();
const result = vm.evalCode(
  `const fmt = v => Array.isArray(v) ? '['+v.map(fmt).join(', ')+']' : v && typeof v==='object' ? JSON.stringify(v) : String(v);
const console={log:(...a)=>print(...a.map(fmt))};console.warn=console.error=console.log;
` + source,
);
let error;
if (result.error) {
  const message = vm.getProp(result.error, "message");
  error =
    vm.typeof(message) === "string"
      ? vm.getString(message).slice(0, 2000)
      : "Execution failed";
  message.dispose();
  result.error.dispose();
} else result.value.dispose();
process.send({ output, error, ms: Date.now() - start });
vm.dispose();
