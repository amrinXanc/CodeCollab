import { language } from "./languages.mjs";
import "monaco-editor/esm/vs/basic-languages/java/java.contribution";
import "monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution";
import "monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution";
import "monaco-editor/esm/vs/basic-languages/sql/sql.contribution";
import "monaco-editor/esm/vs/basic-languages/ruby/ruby.contribution";
import { useEffect, useRef } from "react";
import * as M from "monaco-editor/esm/vs/editor/editor.api.js";
import "monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution";
import "monaco-editor/esm/vs/basic-languages/python/python.contribution";
import "monaco-editor/esm/vs/basic-languages/markdown/markdown.contribution";
import "monaco-editor/esm/vs/editor/contrib/find/browser/findController";
import Worker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import { MonacoBinding } from "y-monaco";
import * as Y from "yjs";
import type { Socket } from "socket.io-client";
(self as any).MonacoEnvironment = { getWorker: () => new Worker() };
M.editor.defineTheme("collab", {
  base: "vs-dark",
  inherit: true,
  rules: [
    { token: "comment", foreground: "81908F", fontStyle: "italic" },
    { token: "keyword", foreground: "C69AFF" },
    { token: "number", foreground: "FFB77E" },
    { token: "identifier", foreground: "A2D9FF" },
    { token: "type.identifier", foreground: "72E3C3" },
    { token: "string", foreground: "A2DC95" },
    { token: "delimiter", foreground: "CAD1DF" },
  ],
  colors: {
    "editor.background": "#111318",
    "editorLineNumber.foreground": "#626977",
    "editorLineNumber.activeForeground": "#bec5d1",
    "editor.lineHighlightBackground": "#191d24",
    "editor.lineHighlightBorder": "#00000000",
    "editorCursor.foreground": "#62e8b4",
    "editorIndentGuide.background1": "#252933",
  },
});
export function Editor({
  doc,
  socket,
  file,
  readOnly,
  position,
  font,
  wrap,
  people,
}: {
  doc: Y.Doc;
  socket: Socket;
  file: any;
  readOnly: boolean;
  position: (p: M.Position) => void;
  font: number;
  wrap: boolean;
  people: any[];
}) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<M.editor.IStandaloneCodeEditor | null>(null);
  useEffect(() => {
    const t = doc.getText("code");
    const model = M.editor.createModel(t.toString(), language(file.path));
    model.updateOptions({
      tabSize: ["java", "python", "c", "cpp"].includes(language(file.path))
        ? 4
        : 2,
      insertSpaces: true,
    });
    const ed = (editor.current = M.editor.create(host.current!, {
      model,
      theme: "collab",
      readOnly,
      automaticLayout: true,
      minimap: { enabled: false },
      fontFamily: "JetBrains Mono, Consolas, monospace",
      fontSize: font,
      lineHeight: Math.round(font * 1.65),
      wordWrap: wrap ? "on" : "off",
      scrollBeyondLastLine: false,
      renderLineHighlight: "all",
      padding: { top: 15 },
      lineNumbersMinChars: 4,
      lineDecorationsWidth: 20,
      folding: false,
      overviewRulerLanes: 0,
      scrollbar: { verticalScrollbarSize: 8 },
      stickyScroll: { enabled: false },
    }));
    const binding = new MonacoBinding(t, model, new Set([ed]));
    position(ed.getPosition()!);
    ed.onDidChangeCursorPosition((e) => {
      position(e.position);
      socket.volatile.emit("cursor", {
        key: file.key,
        line: e.position.lineNumber,
        col: e.position.column,
      });
    });
    document.fonts.ready.then(() => M.editor.remeasureFonts());
    return () => {
      binding.destroy();
      ed.dispose();
      model.dispose();
    };
  }, [doc, file.path, readOnly, font, wrap]);
  useEffect(() => {
    const dec = editor.current!.createDecorationsCollection();
    const cursors = new Map();
    const listener = (p: any) => {
      const user = people.find((u) => u.id === p.id);
      if (!user) return;
      if (p.key !== file.key) cursors.delete(p.id);
      else
        cursors.set(p.id, {
          range: new M.Range(p.line, p.col, p.line, p.col),
          options: {
            beforeContentClassName: "remote",
            after: { content: user.name, inlineClassName: "cursorLabel" },
            stickiness: 1,
          },
        });
      dec.set([...cursors.values()]);
    };
    socket.on("cursor", listener);
    return () => {
      socket.off("cursor", listener);
      dec.clear();
    };
  }, [doc, people, file.path, readOnly, font, wrap]);
  return <div ref={host} className="editor" />;
}
