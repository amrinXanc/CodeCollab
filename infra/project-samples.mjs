export const samples = [
  [
    "JavaScript",
    {
      "src/main.js":
        'import { twice } from "./lib"; console.log(twice(+stdin));',
      "src/lib/index.js": "export const twice=x=>x*2;",
    },
  ],
  [
    "TypeScript",
    {
      "src/main.ts":
        'import { times } from "../lib/math.js"; import n from "./factor.json"; console.log(times(+stdin,n));',
      "lib/math.ts": "export const times=(a:number,b:number)=>a*b;",
      "src/factor.json": "2",
    },
  ],
  [
    "Python",
    {
      "src/main.py": "from calc import twice\nprint(twice(int(input())))",
      "src/calc.py": "def twice(x): return x*2",
    },
  ],
  [
    "Ruby",
    {
      "src/main.rb": "require_relative 'calc'\nputs twice(gets.to_i)",
      "src/calc.rb": "def twice(x); x*2; end",
    },
  ],
  [
    "SQLite",
    {
      "query.sql": ".read db/schema.sql\nSELECT v*2 FROM numbers;",
      "db/schema.sql":
        "CREATE TABLE numbers(v INTEGER); INSERT INTO numbers VALUES(21);",
    },
  ],
  [
    "C",
    {
      "src/main.c":
        '#include "calc.h"\n#include <stdio.h>\nint main(){printf("%d\\n",twice(21));return 0;}',
      "include/calc.h": "int twice(int);",
      "src/lib.c": '#include "calc.h"\nint twice(int x){return x*2;}',
      "other.c": "int main(){return 0;}",
    },
    ["src/lib.c"],
  ],
  [
    "C++",
    {
      "main.cpp":
        '#include "lib/calc.hpp"\n#include <iostream>\nint main(){std::cout<<twice(21)<<std::endl;return 0;}',
      "lib/calc.hpp": "int twice(int);",
      "lib/calc.cpp": '#include "calc.hpp"\nint twice(int x){return x*2;}',
    },
    ["lib/calc.cpp"],
  ],
];
