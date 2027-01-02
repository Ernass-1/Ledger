import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const root = process.cwd();
async function walk(dir) {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) result.push(...await walk(path));
    else result.push(path);
  }
  return result;
}
const files = [...await walk(join(root, "src")), join(root, "index.html")];
const cssFiles = files.filter(path => path.endsWith(".css"));
const sourceFiles = files.filter(path => /\.(jsx?|tsx?|html)$/.test(path) && !path.endsWith(".css"));
const sources = (await Promise.all(sourceFiles.map(path => readFile(path, "utf8")))).join("\n");
const selectors = new Set();
for (const path of cssFiles) {
  const css = await readFile(path, "utf8");
  for (const match of css.matchAll(/\.([A-Za-z_][A-Za-z0-9_-]*)/g)) selectors.add(match[1]);
}
const intentionallyDynamic = new Set(["dashboard-layout-grid", "spend-heat-1", "spend-heat-2", "spend-heat-3", "spend-heat-4", "tab-goals", "tab-recurring", "tab-settings"]);
const candidates = [...selectors].filter(name => !intentionallyDynamic.has(name) && !new RegExp("(^|[^A-Za-z0-9_-])" + name + "([^A-Za-z0-9_-]|$)").test(sources)).sort();
console.log("CSS selector audit");
console.log("Selectors checked:", selectors.size);
console.log("Potentially unused selectors after dynamic-class allowlist:", candidates.length);
console.log("Dynamic selectors retained:", [...intentionallyDynamic].join(", "));
if (candidates.length) console.log(candidates.join("\n"));
console.log("Note: dynamic selectors and third-party injected classes require manual review before deletion.");
