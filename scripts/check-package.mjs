import { execFileSync } from "node:child_process";
import console from "node:console";
import { readFileSync } from "node:fs";
import process from "node:process";

// Fails when the npm tarball would miss the version-matched docs coding agents read from
// node_modules, ship contributor-only files, or carry llms.txt links that do not resolve inside it.
const REQUIRED = [
  "package.json",
  "README.md",
  "LICENSE",
  "CHANGELOG.md",
  "llms.txt",
  "docs/API.md",
  "src/test.ts",
];
const FORBIDDEN = [
  /^AGENTS\.md$/,
  /^ROADMAP\.md$/,
  /^CONTRIBUTING\.md$/,
  /^(example|scripts|tests?|specs?|\.github)\//,
  /\.(test|spec)\.[cm]?[jt]sx?$/,
];
const REPO_BLOB =
  /^https:\/\/github\.com\/vllnt\/convex-permissions\/blob\/[^/]+\/(.+)$/;

const output = execFileSync(
  "npm",
  ["pack", "--dry-run", "--json", "--ignore-scripts"],
  {
    encoding: "utf8",
  },
);
/** @type {{ files: { path: string }[] }[]} */
const [pack] = JSON.parse(output);
const packed = new Set(pack?.files.map((file) => file.path));
/** @type {string[]} */
const errors = [];

REQUIRED.forEach((path) => {
  if (!packed.has(path))
    errors.push(
      `missing from tarball: ${path} (add it to package.json "files")`,
    );
});
packed.forEach((path) => {
  if (FORBIDDEN.some((pattern) => pattern.test(path))) {
    errors.push(
      `must not ship: ${path} (exclude it from package.json "files")`,
    );
  }
});
const llmsTargets = [
  ...readFileSync("llms.txt", "utf8").matchAll(/\]\(([^)\s]+)\)/g),
].map(([, target = ""]) => target);
// Every shipped docs page is listed in llms.txt, so an internal note in docs/ cannot ship unnoticed.
const linked = new Set(llmsTargets.map((target) => target.split("#")[0]));
packed.forEach((path) => {
  if (path.startsWith("docs/") && !linked.has(`./${path}`)) {
    errors.push(
      `${path} ships but llms.txt does not link ./${path}; link it or move it out of docs/`,
    );
  }
});
llmsTargets.forEach((target) => {
  const shipped = REPO_BLOB.exec(target)?.[1];
  if (shipped !== undefined && packed.has(shipped)) {
    errors.push(
      `llms.txt: ${target} ships in the tarball; link it as ./${shipped}`,
    );
  }
  if (/^[a-z]+:/i.test(target) || target.startsWith("#")) return;
  const path = target.split("#")[0] ?? "";
  if (!path.startsWith("./") || !packed.has(path.slice(2))) {
    errors.push(
      `llms.txt: ${target} must be a ./ link to a file in the tarball`,
    );
  }
});

if (errors.length > 0) {
  errors.forEach((error) => {
    console.error(`FAIL ${error}`);
  });
  process.exitCode = 1;
} else {
  console.info(
    `OK    package files: ${packed.size} packed, docs and llms.txt links present`,
  );
}
