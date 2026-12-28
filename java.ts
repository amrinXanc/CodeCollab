// Run the bundled javac/TeaVM browser worker with a deadline covering compilation too.
export function runJava(
  source: string,
  input: string,
): Promise<{ output?: string; error?: string; ms?: number }> {
  return new Promise((resolve) => {
    if (source.length > 64000)
      return resolve({ error: "Source exceeds 64K characters" });
    const code = source.replace(
      /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"/g,
      " ",
    );
    const name =
      code.match(
        /\bpublic\s+(?:(?:final|abstract|strictfp)\s+)*(?:class|record|enum)\s+([\w$]+)/,
      )?.[1] ??
      code.match(/\bclass\s+([\w$]+)/)?.[1] ??
      "Main";
    const pkg = code.match(/\bpackage\s+([\w.$]+)\s*;/)?.[1];
    const mainClass = pkg ? pkg + "." + name : name;
    const worker = new Worker(
      "/api/java/worker-java.js?file=" + encodeURIComponent(name + ".java"),
    );
    const start = performance.now();
    const timer = setTimeout(
      () => finish("Java compilation or execution timed out"),
      20000,
    );
    function finish(error?: string, output = "") {
      clearTimeout(timer);
      worker.terminate();
      resolve({
        output: output.slice(0, 32000),
        error: error?.slice(0, 32000),
        ms: Math.round(performance.now() - start),
      });
    }
    worker.onerror = () =>
      finish(
        "Java worker failed. Use a recent browser with WebAssembly GC support.",
      );
    worker.onmessage = ({ data }) => {
      if (data.type === "initialized")
        worker.postMessage({
          cmd: "run",
          mainClass,
          source,
          input,
          platform: "posix",
        });
      if (data.type === "init-error") finish(String(data.error));
      if (data.type === "result")
        finish(
          data.ok ? undefined : data.stderr || data.error || "Java failed",
          (data.stdout || "") + (data.ok ? data.stderr || "" : ""),
        );
    };
    worker.postMessage({
      cmd: "init",
      baseUrl: new URL("/api/java/teavm/", location.origin).href,
      persistFiles: false,
    });
  });
}
