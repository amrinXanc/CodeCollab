export const files = {
  "src/twoSum.js": `// Find two numbers that add up to the target
function twoSum(nums, target) {
  const seen = new Map();

  for (let i = 0; i < nums.length; i++) {
    const complement = target - nums[i];

    if (seen.has(complement)) {
      return [seen.get(complement), i];
    }

    seen.set(nums[i], i);
  }

  return [];
}

// Test cases
console.log(twoSum([2, 7, 11, 15], 9));
console.log(twoSum([3, 2, 4], 6));
console.log(twoSum([3, 3], 6));`,
  "src/binarySearch.js": `function binarySearch(nums, target) {
  let low = 0, high = nums.length - 1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (nums[mid] === target) return mid;
    if (nums[mid] < target) low = mid + 1;
    else high = mid - 1;
  }
  return -1;
}

console.log(binarySearch([1, 3, 5], 3));`,
  "src/utils.js":
    "const range = n => Array.from({length: n}, (_, i) => i);\nconsole.log(range(5));",
  "tests/cases.json": '[{"nums":[2,7,11,15],"target":9,"expected":[0,1]}]',
  "package.json": '{\n  "name": "algorithm-lab",\n  "version": "1.0.0"\n}',
  "README.md":
    "# Algorithm Lab\n\nPractice algorithms together. Open a JavaScript file and press Ctrl + Enter to run it.\n\nUse the history panel to save a checkpoint before refactoring.",
};
export const sample = [
  [
    "Alex Chen",
    "#ae96ff",
    "I added the first pass for Two Sum. Can someone check the edge cases?",
  ],
  ["Maya Patel", "#f9b77d", "On it! What about duplicate numbers?"],
  ["Alex Chen", "#ae96ff", "Good catch. Try this one 👇", "twoSum([3, 3], 6)"],
  ["Maya Patel", "#f9b77d", "Returns [0, 1] as expected. Looks good to me! 🙌"],
];
