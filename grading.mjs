import { randomInt } from "node:crypto";
export const bank = [
  {
    id: "sum",
    topic: "Math",
    title: "Sum of two numbers",
    level: "Easy",
    prompt:
      "Read two space-separated integers on one line. Print their sum. Each integer is between −1,000,000 and 1,000,000.",
    cases: [
      ["2 7", "9"],
      ["-4 9", "5"],
      ["0 0", "0"],
      ["-9 -12", "-21"],
      ["1000000 -1", "999999"],
    ],
  },
  {
    id: "palindrome",
    topic: "Strings",
    title: "Palindrome check",
    level: "Easy",
    prompt:
      "Read one nonempty word of at most 100 lowercase English letters. Print YES if it reads the same in both directions and NO otherwise.",
    cases: [
      ["racecar", "YES"],
      ["hello", "NO"],
      ["a", "YES"],
      ["abca", "NO"],
      ["abba", "YES"],
    ],
  },
  {
    id: "unique",
    topic: "Hash maps",
    title: "First unique character",
    level: "Medium",
    prompt:
      "Read one word of 1 to 100 lowercase English letters. Print the zero-based index of the first character that occurs exactly once. Print -1 if none exists.",
    cases: [
      ["swiss", "1"],
      ["aabb", "-1"],
      ["x", "0"],
      ["abacb", "3"],
      ["aabbccddz", "8"],
    ],
  },
  {
    id: "brackets",
    topic: "Stacks",
    title: "Balanced brackets",
    level: "Medium",
    prompt:
      "Read a string of 1 to 100 brackets using (), [] and {}. Print YES if each opening bracket has a matching close in the correct nesting order. Otherwise print NO.",
    cases: [
      ["([]){}", "YES"],
      ["([)]", "NO"],
      ["]", "NO"],
      ["(((", "NO"],
      ["{[()()]}", "YES"],
    ],
  },
  {
    id: "subarray",
    topic: "Dynamic programming",
    title: "Maximum subarray",
    level: "Medium",
    prompt:
      "Read one line containing 1 to 100 space-separated integers from -1000 to 1000. Print the largest sum of a nonempty contiguous subarray.",
    cases: [
      ["-2 1 -3 4 -1 2 1 -5 4", "6"],
      ["-4 -2 -7", "-2"],
      ["0", "0"],
      ["3 -1 4 -8 5", "6"],
      ["999 999 1", "1999"],
    ],
  },
  {
    id: "sql",
    topic: "SQL",
    title: "Second highest score",
    level: "Medium",
    prompt:
      "The SQLite table scores(points INTEGER NOT NULL) is populated for each test. Return the second highest distinct score as one row. Return -1 if fewer than two distinct scores exist.",
    cases: [
      ["90 70 90 50", "70"],
      ["8 8", "-1"],
      ["1", "-1"],
      ["2 5 7 1", "5"],
      ["50 20 30 40 40", "40"],
    ],
  },
];
// Reference solutions run only on the server to prepare randomized private cases.
const problems = new Map();
function add(id, title, level, topic, prompt, examples, generate, solve) {
  problems.set(id, { generate, solve });
  bank.push({ id, title, level, topic, prompt, cases: examples });
}
const line =
  "Read one line of 1 to 60 space-separated integers between -100 and 100. ";
const list = (s) => s.split(" ").map(Number);
const numbers = (i) =>
  Array.from({ length: [1, 8, 18][i] }, () => randomInt(-100, 101)).join(" ");
const letters = (i) =>
  Array.from({ length: [1, 10, 30][i] }, () => "abcdeiou"[randomInt(8)]).join(
    "",
  );
const wordInput = "Read one word of 1 to 60 lowercase English letters. ";
add(
  "vowels",
  "Count vowels",
  "Easy",
  "Strings",
  wordInput + "Print the number of vowels (a, e, i, o, u).",
  [
    ["cloud", "2"],
    ["sky", "0"],
  ],
  letters,
  (s) => s.replace(/[^aeiou]/g, "").length,
);
add(
  "range",
  "Array range",
  "Easy",
  "Arrays",
  line + "Print the largest value minus the smallest.",
  [
    ["3 -5 9", "14"],
    ["7 7", "0"],
  ],
  numbers,
  (s) => Math.max(...list(s)) - Math.min(...list(s)),
);
add(
  "distinct",
  "Distinct values",
  "Easy",
  "Hash maps",
  line + "Print the number of distinct values.",
  [
    ["2 2 -1 2 0", "3"],
    ["4", "1"],
  ],
  (i) => numbers(i) + " 0 0",
  (s) => new Set(list(s)).size,
);
add(
  "gcd",
  "Greatest common divisor",
  "Easy",
  "Math",
  "Read two positive integers up to 10000 separated by a space. Print their greatest common divisor.",
  [
    ["54 24", "6"],
    ["17 5", "1"],
  ],
  (i) => {
    const k = randomInt(2, 99);
    return [k * (i + 1), k * randomInt(1, 100)].join(" ");
  },
  (s) => {
    let [a, b] = list(s);
    while (b) [a, b] = [b, a % b];
    return a;
  },
);
add(
  "zeros",
  "Move zeroes",
  "Easy",
  "Arrays",
  line +
    "Move all zeroes to the end, keeping the other values in order. Print the result separated by single spaces.",
  [
    ["0 4 0 -2", "4 -2 0 0"],
    ["1 2", "1 2"],
  ],
  (i) => "0 " + numbers(i) + " 0",
  (s) => {
    const a = list(s);
    return [...a.filter(Boolean), ...a.filter((x) => !x)].join(" ");
  },
);
add(
  "window",
  "Longest unique substring",
  "Medium",
  "Sliding window",
  wordInput +
    "Print the length of the longest contiguous substring with no repeated characters.",
  [
    ["abcabcbb", "3"],
    ["bbbb", "1"],
  ],
  letters,
  (s) => {
    let best = 0,
      t = "";
    for (const c of s) {
      t = t.slice(t.indexOf(c) + 1) + c;
      best = Math.max(best, t.length);
    }
    return best;
  },
);
add(
  "profit",
  "Best single trade",
  "Medium",
  "Arrays",
  "Read 1 to 60 daily prices from 0 to 100 on one line separated by spaces. Buy once and sell on a later day. Print the maximum profit, or 0 if no profitable trade exists.",
  [
    ["7 1 5 3 6 4", "5"],
    ["9 5 3", "0"],
  ],
  (i) => list(numbers(i)).map(Math.abs).join(" "),
  (s) => {
    let low = Infinity,
      best = 0;
    for (const x of list(s)) {
      low = Math.min(low, x);
      best = Math.max(best, x - low);
    }
    return best;
  },
);
add(
  "increasing",
  "Increasing subsequence",
  "Medium",
  "Dynamic programming",
  line +
    "Print the length of the longest strictly increasing subsequence. You may skip elements without changing their order.",
  [
    ["10 9 2 5 3 7 18", "4"],
    ["2 2 2", "1"],
  ],
  numbers,
  (s) => {
    const a = list(s),
      d = a.map(() => 1);
    for (let i = 0; i < a.length; i++)
      for (let j = 0; j < i; j++)
        if (a[j] < a[i]) d[i] = Math.max(d[i], d[j] + 1);
    return Math.max(...d);
  },
);
add(
  "duplicates",
  "Repeated scores",
  "Medium",
  "SQL",
  "The SQLite table scores(points INTEGER NOT NULL) is populated for each test. Return one row with the number of distinct scores that occur more than once.",
  [
    ["7 7 3 3 3 9", "2"],
    ["1 2 3", "0"],
  ],
  (i) => numbers(i) + " 4 4",
  (s) => {
    const a = list(s);
    return new Set(a.filter((v, j) => a.indexOf(v) !== j)).size;
  },
);
const heights = (i) => list(numbers(i)).map(Math.abs).join(" ");
const bars =
  "Read 1 to 60 bar heights (integers from 0 to 100) on one line separated by spaces. Each bar has width 1. ";
add(
  "rain",
  "Trapped rainwater",
  "Hard",
  "Two pointers",
  bars + "Print the total units of water trapped between bars after rain.",
  [
    ["3 0 2 0 4", "7"],
    ["1 2 3", "0"],
  ],
  heights,
  (s) => {
    const a = list(s);
    return a.reduce(
      (total, v, i) =>
        total +
        Math.min(Math.max(...a.slice(0, i + 1)), Math.max(...a.slice(i))) -
        v,
      0,
    );
  },
);
add(
  "histogram",
  "Largest histogram rectangle",
  "Hard",
  "Stacks",
  bars +
    "Print the maximum area of a rectangle under contiguous bars. Its height cannot exceed the shortest included bar.",
  [
    ["2 1 5 6 2 3", "10"],
    ["2 4", "4"],
  ],
  heights,
  (s) => {
    const a = list(s);
    let best = 0;
    for (let i = 0; i < a.length; i++) {
      let min = Infinity;
      for (let j = i; j < a.length; j++) {
        min = Math.min(min, a[j]);
        best = Math.max(best, min * (j - i + 1));
      }
    }
    return best;
  },
);
add(
  "cuts",
  "Palindrome partitioning",
  "Hard",
  "Dynamic programming",
  wordInput +
    "Print the fewest cuts between characters needed to split the word into palindromes. A palindrome reads the same forwards and backwards.",
  [
    ["aab", "1"],
    ["racecar", "0"],
  ],
  letters,
  (s) => {
    const cuts = [-1];
    for (let j = 1; j <= s.length; j++) {
      cuts[j] = j - 1;
      for (let i = 0; i < j; i++) {
        const p = s.slice(i, j);
        if (p === p.split("").reverse().join(""))
          cuts[j] = Math.min(cuts[j], cuts[i] + 1);
      }
    }
    return cuts[s.length];
  },
);
export const starters = {
  javascript: "const input = stdin.trim();\n\n// Write your solution here\n",
  typescript:
    "const input: string = stdin.trim();\n\n// Write your solution here\n",
  python: "data = input().strip()\n\n# Write your solution here\n",
  ruby: "data = gets.strip\n\n# Write your solution here\n",
  cpp: "#include <iostream>\n#include <string>\n\nint main() {\n    std::string input;\n    std::getline(std::cin, input);\n    // Write your solution here\n    return 0;\n}\n",
  c: "#include <stdio.h>\n\nint main(void) {\n    char input[1024];\n    fgets(input, sizeof(input), stdin);\n    // Write your solution here\n    return 0;\n}\n",
  java: "import java.util.Scanner;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner scanner = new Scanner(System.in);\n        String input = scanner.nextLine();\n        // Write your solution here\n    }\n}\n",
  sql: "-- Write a single query against scores(points)\n",
};

// Keep examples fixed and generate private cases for each copy of the library.
export function privateCase(id, index) {
  const n = () => randomInt(1, 1001);
  const word = () =>
    Array.from({ length: randomInt(4, 12) }, () =>
      String.fromCharCode(97 + randomInt(26)),
    ).join("");
  const reverse = (s) => Array.from(s).reverse().join("");
  if (problems.has(id)) {
    const { generate, solve } = problems.get(id);
    const input = generate(index);
    return [input, String(solve(input))];
  }
  switch (id) {
    case "sum": {
      const a = n(),
        b = index === 0 ? -a : index === 1 ? -n() : n();
      return [a + " " + b, String(a + b)];
    }
    case "palindrome": {
      const w = word(),
        p = w + (index === 1 ? "a" : "") + reverse(w);
      return index === 2 ? ["a" + p + "b", "NO"] : [p, "YES"];
    }
    case "unique": {
      const w = word(),
        text = index === 0 ? w + w : index === 1 ? w + word() + w : word();
      const i = Array.from(text).findIndex(
        (c) => text.indexOf(c) === text.lastIndexOf(c),
      );
      return [text, String(i)];
    }
    case "brackets": {
      let p = "";
      for (let j = 0; j < 9; j++) {
        const [l, r] = ["()", "[]", "{}"][randomInt(3)];
        p = randomInt(2) ? l + p + r : p + l + r;
      }
      return index === 0
        ? [p, "YES"]
        : [index === 1 ? p + "(" : p + "([)]", "NO"];
    }
    case "subarray": {
      const arr = Array.from({ length: randomInt(4, 14) }, () =>
        index === 0 ? -n() : randomInt(-1000, 1001),
      );
      let best = -Infinity,
        total = 0;
      for (const v of arr) {
        total = Math.max(v, total + v);
        best = Math.max(best, total);
      }
      return [arr.join(" "), String(best)];
    }
    case "sql": {
      const max = n() + 5,
        second = randomInt(2, max);
      return index === 0
        ? [[max, max, max].join(" "), "-1"]
        : [[max, second, max, second - 1, second].join(" "), String(second)];
    }
    default:
      throw Error("Unknown problem");
  }
}

export function summarize(runs, previous) {
  const stats = {
    runs: 0,
    checks: 0,
    submissions: 0,
    best: null,
    latest: null,
    firstPass: null,
    ...previous,
  };
  for (const run of [...runs].reverse()) {
    if (run.op === "inspect") {
      stats.checks++;
      continue;
    }
    if (run.op !== "submit") {
      stats.runs++;
      continue;
    }
    stats.submissions++;
    const passed = run.results.filter((x) => x.pass).length;
    stats.latest = passed;
    stats.best = Math.max(stats.best ?? 0, passed);
    if (passed === run.results.length && passed && !stats.firstPass)
      stats.firstPass = run.time;
  }
  return stats;
}
