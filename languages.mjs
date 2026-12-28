export const languages = [
  {
    id: "javascript",
    label: "JavaScript",
    ext: "js",
    command: "qjs",
    sample: 'console.log("Hello, CodeCollab!");',
  },
  {
    id: "python",
    label: "Python",
    ext: "py",
    command: "python",
    sample: 'print("Hello, CodeCollab!")',
  },
  {
    id: "java",
    label: "Java",
    ext: "java",
    command: "java",
    sample:
      'public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello, CodeCollab!");\n    }\n}',
  },
  {
    id: "cpp",
    label: "C++",
    ext: "cpp",
    command: "clang++",
    sample:
      '#include <iostream>\n\nint main() {\n    std::cout << "Hello, CodeCollab!" << std::endl;\n    return 0;\n}',
  },
  {
    id: "c",
    label: "C",
    ext: "c",
    command: "clang",
    sample:
      '#include <stdio.h>\n\nint main(void) {\n    puts("Hello, CodeCollab!");\n    return 0;\n}',
  },
  {
    id: "typescript",
    label: "TypeScript",
    ext: "ts",
    command: "tsc + qjs",
    sample:
      'const greeting: string = "Hello, CodeCollab!";\nconsole.log(greeting);',
  },
  {
    id: "ruby",
    label: "Ruby",
    ext: "rb",
    command: "ruby",
    sample: 'puts "Hello, CodeCollab!"',
  },
  {
    id: "sql",
    label: "SQL (SQLite)",
    ext: "sql",
    command: "sqlite3",
    sample: "SELECT 'Hello, CodeCollab!';",
  },
];
export function runtime(path) {
  const ext = path.endsWith(".C")
    ? "cpp"
    : path.match(/\.([^.\/]+)$/)?.[1].toLowerCase();
  return languages.find(
    (l) => l.ext === ext || (l.ext === "cpp" && ["cc", "cxx"].includes(ext)),
  );
}
export function language(path) {
  return (
    runtime(path)?.id ||
    (/\.md$/i.test(path)
      ? "markdown"
      : /\.json$/i.test(path)
        ? "json"
        : "plaintext")
  );
}
