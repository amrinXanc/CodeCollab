import test from "node:test";
import assert from "node:assert/strict";
import { snapshot } from "./snapshot.mjs";
import { run } from "./runner.mjs";

function prepare(contents, units = []) {
  const files = Object.entries(contents).map(([path, text]) => ({
    path,
    text,
    key: path,
  }));
  return snapshot(files, { ...files[0], units }, (f) => f.text);
}
async function execute(contents, units) {
  const { lang, source, project } = prepare(contents, units);
  return run(lang, source, lang === "sql" ? "" : "21\n", "test", project);
}
import { samples } from "./infra/project-samples.mjs";
for (const [name, sources, units] of samples)
  test(name + " local project", async () => {
    const r = await execute(sources, units);
    assert.equal(r.output?.trim(), "42", JSON.stringify(r));
    assert.ok(!r.error, r.error);
  });
test("missing modules and invalid paths return explicit errors", async () => {
  assert.throws(
    () => prepare({ "../main.py": "print(1)" }),
    /invalid project path/,
  );
  assert.throws(
    () => prepare({ "main.c": "" }, ["missing.c"]),
    /selection changed/,
  );
  assert.match(
    (await execute({ "main.js": 'import "./missing.js";' })).error,
    /Cannot resolve/,
  );
  assert.match(
    (await execute({ "main.js": 'import "example-package";' })).error,
    /relative workspace import/,
  );
});
