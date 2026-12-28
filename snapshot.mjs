import { runtime } from "./languages.mjs";

const extensions = {
  javascript: /\.(js|ts|json|mjs|cjs)$/i,
  python: /\.(py|txt|json|csv)$/i,
  ruby: /\.(rb|txt|json|csv)$/i,
  c: /\.(c|h|inc|txt|csv)$/i,
  cpp: /\.(cpp|cxx|cc|h|hpp|hxx|hh|inc|inl|txt|csv)$|\.C$/i,
  sql: /\.sql$/i,
};
extensions.typescript = extensions.javascript;

// Only the authenticated workspace snapshot supplies source text and paths.
export function snapshot(files, request, read) {
  const entry = files.find(
    (f) => f.key === request.key && f.path === request.path,
  );
  if (!entry) throw Error("Entry file changed. Choose it again.");
  const lang = runtime(entry.path)?.id;
  if (!lang || !extensions[lang])
    throw Error("Choose a supported project entry file.");
  const compiled = lang === "c" || lang === "cpp";
  const wanted = new Set([entry.key]);
  if (compiled) {
    if (!Array.isArray(request.units) || request.units.length > 7)
      throw Error("Choose up to 7 supporting source files.");
    for (const key of request.units) {
      const unit = files.find((f) => f.key === key);
      if (!unit || runtime(unit.path)?.id !== lang)
        throw Error("Source selection changed. Choose files again.");
      wanted.add(key);
    }
  }
  const project = { entry: entry.path, files: [], units: [entry.path] };
  let size = 0,
    source;
  for (const f of files) {
    if (!extensions[lang].test(f.path)) continue;
    if (compiled && runtime(f.path) && !wanted.has(f.key)) continue;
    if (
      f.path.length > 120 ||
      /[\\\x00-\x1f]/.test(f.path) ||
      f.path.split("/").some((p) => !p || p === "." || p === "..")
    )
      throw Error("Rename invalid project path: " + f.path);
    const text = read(f);
    size += Buffer.byteLength(text);
    if (size > 512 * 1024 || project.files.length >= 200)
      throw Error(
        "Run project supports up to 200 relevant files and 512 KiB of text.",
      );
    if (f === entry) source = text;
    else if (compiled && wanted.has(f.key)) project.units.push(f.path);
    project.files.push({ path: f.path, text });
  }
  return { lang, source, project };
}
