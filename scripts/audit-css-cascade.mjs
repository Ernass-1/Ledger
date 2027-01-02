import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const css = await readFile(resolve(process.cwd(), "src/style.css"), "utf8");
const skipTrivia = (source, index, end) => {
  while (index < end) {
    if (/\\s/.test(source[index])) { index++; continue; }
    if (source.slice(index, index + 2) === "/*") {
      const close = source.indexOf("*/", index + 2);
      index = close < 0 ? end : close + 2;
      continue;
    }
    break;
  }
  return index;
};
const findBoundary = (source, start, end) => {
  let quote = "", comment = false, parens = 0;
  for (let index = start; index < end; index++) {
    const char = source[index], next = source[index + 1];
    if (comment) { if (char === "*" && next === "/") { comment = false; index++; } continue; }
    if (quote) { if (char === "\\\\") { index++; continue; } if (char === quote) quote = ""; continue; }
    if (char === "/" && next === "*") { comment = true; index++; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === "(") parens++;
    else if (char === ")") parens--;
    else if (!parens && (char === "{" || char === ";")) return index;
  }
  return -1;
};
const findClose = (source, open, end) => {
  let depth = 1, quote = "", comment = false;
  for (let index = open + 1; index < end; index++) {
    const char = source[index], next = source[index + 1];
    if (comment) { if (char === "*" && next === "/") { comment = false; index++; } continue; }
    if (quote) { if (char === "\\\\") { index++; continue; } if (char === quote) quote = ""; continue; }
    if (char === "/" && next === "*") { comment = true; index++; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === "{") depth++;
    else if (char === "}" && --depth === 0) return index;
  }
  throw new Error("Unbalanced CSS block");
};
const declarationRanges = (source, start, end) => {
  const ranges = [];
  let segment = start, quote = "", comment = false, parens = 0;
  for (let index = start; index < end; index++) {
    const char = source[index], next = source[index + 1];
    if (comment) { if (char === "*" && next === "/") { comment = false; index++; } continue; }
    if (quote) { if (char === "\\\\") { index++; continue; } if (char === quote) quote = ""; continue; }
    if (char === "/" && next === "*") { comment = true; index++; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === "(") parens++;
    else if (char === ")") parens--;
    else if (char === ";" && !parens) { ranges.push([segment, index + 1]); segment = index + 1; }
  }
  if (segment < end) ranges.push([segment, end]);
  return ranges;
};
const findColon = (source, start, end) => {
  let quote = "", comment = false, parens = 0;
  for (let index = start; index < end; index++) {
    const char = source[index], next = source[index + 1];
    if (comment) { if (char === "*" && next === "/") { comment = false; index++; } continue; }
    if (quote) { if (char === "\\\\") { index++; continue; } if (char === quote) quote = ""; continue; }
    if (char === "/" && next === "*") { comment = true; index++; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === "(") parens++;
    else if (char === ")") parens--;
    else if (char === ":" && !parens) return index;
  }
  return -1;
};

const previousDeclarations = new Map();
const mediaCounts = new Map();
let rules = 0, declarations = 0, redundant = 0;
const walk = (start, end, context = []) => {
  let index = start;
  while ((index = skipTrivia(css, index, end)) < end) {
    const boundary = findBoundary(css, index, end);
    if (boundary < 0) break;
    if (css[boundary] === ";") { index = boundary + 1; continue; }
    const close = findClose(css, boundary, end);
    const prelude = css.slice(index, boundary).trim().replace(/\\s+/g, " ");
    if (/^@media\\b/i.test(prelude)) mediaCounts.set(prelude, (mediaCounts.get(prelude) || 0) + 1);
    if (/^@(media|supports|container|layer|document)\\b/i.test(prelude)) {
      walk(boundary + 1, close, [...context, prelude]);
    } else if (!prelude.startsWith("@")) {
      rules++;
      for (const [from, to] of declarationRanges(css, boundary + 1, close)) {
        const colon = findColon(css, from, to);
        if (colon < 0) continue;
        const property = css.slice(from, colon).trim().toLowerCase();
        if (!property) continue;
        const value = css.slice(colon + 1, to).replace(/\\/\\*[\\s\\S]*?\\*\\//g, "").trim();
        const important = /!\\s*important\\s*$/i.test(value);
        const key = context.join(" > ") + "::" + prelude + "::" + property;
        const previous = previousDeclarations.get(key) || [];
        for (const item of previous) if (important || !item.important) redundant++;
        const retained = previous.filter(item => !(important || !item.important));
        retained.push({ important });
        previousDeclarations.set(key, retained);
        declarations++;
      }
    }
    index = close + 1;
  }
};
walk(0, css.length);
const mediaBlockCount = [...mediaCounts.values()].reduce((sum, count) => sum + count, 0);
console.log("CSS cascade consolidation audit");
console.log("Rules checked:", rules);
console.log("Declarations checked:", declarations);
console.log("Redundant overridden declarations:", redundant);
console.log("Media query blocks:", mediaBlockCount);
console.log("Repeated media query groups:", [...mediaCounts.values()].filter(count => count > 1).length);
if (redundant) {
  console.error("Remove redundant declarations for the same selector/property/context before merging media blocks.");
  process.exitCode = 1;
}
