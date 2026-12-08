import console from "node:console";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import process from "node:process";

import { parseMarkdown, TS_LIKE } from "./markdown.mjs";

// Writes every ```ts block of the given markdown files to <out-dir>/<file>-L<line>.ts so
// scripts/test-package.sh can type-check each one against the packed tarball. A type
// error names the doc and the line its block starts on.
//
// A block that declares `export interface X` or `export type X` restates a package type,
// so the extractor appends a two-way type-equality assertion against the package's own
// export of X: if the doc drifts from the code, the type-check fails.
//
// Usage: node scripts/extract-document-examples.mjs <out-dir> <file.md>...

const PACKAGE = "@vllnt/convex-permissions";

/**
 * The type-equality assertions for the package types a block restates.
 *
 * @param {string} body
 * @returns {string[]}
 */
function equalityChecks(body) {
  return [
    ...body.matchAll(/^export\s+(?:interface|type)\s+([A-Za-z_$][\w$]*)/gm),
  ].map(
    ([, name = ""]) =>
      `import type { ${name} as __Package_${name} } from "${PACKAGE}";\n` +
      `export const __same_${name}: __Equals<${name}, __Package_${name}> = true;`,
  );
}

/**
 * The assertions appended to a block, with the helper type they use.
 *
 * @param {string[]} checks
 */
function equalityBlock(checks) {
  return checks.length === 0
    ? ""
    : "\n// Added by extract-document-examples.mjs: the doc's declaration must equal the package export.\n" +
        "type __Equals<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;\n" +
        `${checks.join("\n")}\n`;
}

/**
 * Why a TypeScript block cannot be type-checked, or undefined.
 *
 * @param {string} file
 * @param {import("./markdown.mjs").Fence} fence
 */
function fenceProblem(file, fence) {
  if (fence.info !== "ts")
    return `${file}:${fence.line}: tag "${fence.info}" is TypeScript but not plain ts, so it is not type-checked; use \`\`\`ts`;
  if (!fence.closed)
    return `${file}:${fence.line}: ts block is never closed; add the closing fence`;
  return;
}

/**
 * Writes each plain ```ts block of `files` into `outDirectory`.
 *
 * @param {string} outDirectory
 * @param {string[]} files
 */
function extract(outDirectory, files) {
  /** @type {string[]} */
  const errors = [];
  let count = 0;
  let asserted = 0;
  files.forEach((file) => {
    parseMarkdown(readFileSync(file, "utf8"))
      .fences.filter((fence) => TS_LIKE.test(fence.lang))
      .forEach((fence) => {
        const problem = fenceProblem(file, fence);
        if (problem !== undefined) {
          errors.push(problem);
          return;
        }
        const body = fence.body.join("\n");
        const checks = equalityChecks(body);
        const equals = equalityBlock(checks);
        asserted += checks.length;
        writeFileSync(
          join(outDirectory, `${basename(file, ".md")}-L${fence.line}.ts`),
          `${body}\n${equals}`,
        );
        count++;
      });
  });
  return { asserted, count, errors };
}

const [outDirectory, ...files] = process.argv.slice(2);
if (outDirectory === undefined || outDirectory === "" || files.length === 0) {
  console.error("usage: extract-document-examples.mjs <out-dir> <file.md>...");
  process.exitCode = 2;
} else {
  mkdirSync(outDirectory, { recursive: true });
  const { asserted, count, errors } = extract(outDirectory, files);
  if (errors.length > 0) {
    errors.forEach((error) => {
      console.error(`FAIL ${error}`);
    });
    process.exitCode = 1;
  } else if (count === 0) {
    console.error("FAIL no ```ts blocks found");
    process.exitCode = 1;
  } else {
    console.info(
      `OK    extracted ${count} ts examples, ${asserted} type-equality assertion(s)`,
    );
  }
}
