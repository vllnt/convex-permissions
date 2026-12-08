import { execFileSync } from "node:child_process";
import console from "node:console";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, normalize, relative, resolve } from "node:path";
import process from "node:process";

import ts from "typescript";

import { parseMarkdown, TS_LIKE } from "./markdown.mjs";

// Fails when the docs drift from the code or from the agent-first README contract:
// README section order, install command, version line, and first permission check
// placement, fenced code languages, relative links and anchors, public exports (found
// with the TypeScript compiler) in the README API table, thrown errors (found in the
// TypeScript AST) in the README errors table, the exact Links / footer / llms.txt
// Ecosystem blocks, one shared package description, and stray links to the old company
// domain. Every failure names the fix. Run with `pnpm check:docs` (part of `pnpm lint`).

const PACKAGE = "@vllnt/convex-permissions";
const README = "README.md";
const API = "docs/API.md";
const LLMS = "llms.txt";
const CHANGELOG = "CHANGELOG.md";
const LINKED_DOCS = [README, API, LLMS, CHANGELOG];
const FENCED_DOCS = [README, API, LLMS, CHANGELOG, "CONTRIBUTING.md"];

const README_TITLE = "# @vllnt/convex-permissions";
const README_SECTIONS = [
  "For coding agents",
  "When to use",
  "Install",
  "Quick start",
  "API",
  "Common tasks",
  "Errors and fixes",
  "Limits and gotchas",
  "Compatibility",
  "Testing",
  "Security",
  "Related packages",
  "Contributing",
  "Links",
  "License",
];
const FIRST_LINES = 40;
const INSTALL_COMMAND = "npm install @vllnt/convex-permissions";

const LINKS_BLOCK = `## Links

- Docs and changelog: [oss.vllnt.com/packages/convex-permissions](https://oss.vllnt.com/packages/convex-permissions) · [release feed](https://oss.vllnt.com/packages/convex-permissions/rss.xml)
- All @vllnt packages: [oss.vllnt.com](https://oss.vllnt.com) · [search packages and docs on index.vllnt.com](https://index.vllnt.com)
- Source and issues: [GitHub](https://github.com/vllnt/convex-permissions) · [issues](https://github.com/vllnt/convex-permissions/issues) · [npm](https://www.npmjs.com/package/@vllnt/convex-permissions)
- Questions and updates: [Discord](https://bntvllnt.com/discord) · [X @bntvllnt](https://x.com/bntvllnt)
- Company and author: [vllnt.com](https://vllnt.com) · [bntvllnt.com](https://bntvllnt.com) · [GitHub @bntvllnt](https://github.com/bntvllnt) · [LinkedIn](https://linkedin.com/in/bntvllnt)
- Sponsor: [GitHub Sponsors](https://github.com/sponsors/bntvllnt)
`;
const FOOTER = `---

Part of [vllnt open source](https://oss.vllnt.com) · [Package page](https://oss.vllnt.com/packages/convex-permissions) · [vllnt.com](https://vllnt.com) · Built by [bntvllnt](https://bntvllnt.com)
`;
const ECOSYSTEM_BLOCK = `## Ecosystem

- [Package page](https://oss.vllnt.com/packages/convex-permissions)
- [Release feed](https://oss.vllnt.com/packages/convex-permissions/rss.xml)
- [All @vllnt packages](https://oss.vllnt.com/llms.txt)
- [Search vllnt packages and docs](https://index.vllnt.com)
- [vllnt](https://vllnt.com/llms.txt)
- [Author](https://bntvllnt.com)
`;
// Built from parts so this file does not match its own check.
const OLD_DOMAIN = new RegExp(
  ["vllnt", "\\.", "ai(?![A-Za-z0-9-])"].join(""),
  "i",
);

/** @type {string[]} */
const errors = [];
/**
 * @param {string} file
 * @param {string} problem
 * @param {string} fix
 */
const fail = (file, problem, fix) =>
  errors.push(`FAIL ${file}: ${problem}\n     fix: ${fix}`);
/** @param {string} path */
const read = (path) => readFileSync(path, "utf8").replaceAll("\r\n", "\n");

const VERSION_LINE =
  /^These docs describe version (\S+)\. If `npm view @vllnt\/convex-permissions version` prints an older version, install `@vllnt\/convex-permissions@canary` or read the README inside your installed package\.$/;

/**
 * GitHub-style heading anchors (lowercase, punctuation dropped, spaces to hyphens).
 *
 * @param {string} text
 */
function anchorsOf(text) {
  const { inCode, lines } = parseMarkdown(text);
  /** @type {Map<string, number>} */
  const seen = new Map();
  /** @type {Set<string>} */
  const anchors = new Set();
  lines.forEach((line, index) => {
    const heading = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line)?.[1];
    if (heading === undefined || inCode[index]) return;
    const base = heading
      .replaceAll(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .trim()
      .toLowerCase()
      .replaceAll(/[^\p{L}\p{N}\p{M}\s_-]/gu, "")
      .replaceAll(/\s/g, "-");
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    anchors.add(count === 0 ? base : `${base}-${count}`);
  });
  return anchors;
}

/**
 * Markdown links outside code, as { text, target, line }.
 *
 * @param {string} text
 * @returns {{ line: number, target: string, text: string }[]}
 */
function linksOf(text) {
  const { inCode, lines } = parseMarkdown(text);
  return lines.flatMap((line, index) => {
    if (inCode[index]) return [];
    const prose = line.replaceAll(/`[^`]*`/g, "");
    return [...prose.matchAll(/\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map(
      ([, linkText = "", target = ""]) => ({
        line: index + 1,
        target,
        text: linkText,
      }),
    );
  });
}

/**
 * Lines of one `## heading` section of a markdown file.
 *
 * @param {string} text
 * @param {string} heading
 */
function section(text, heading) {
  const { inCode, lines } = parseMarkdown(text);
  const start = lines.findIndex(
    (line, index) => !inCode[index] && line === `## ${heading}`,
  );
  if (start === -1) return [];
  const end = lines.findIndex(
    (line, index) => index > start && !inCode[index] && line.startsWith("## "),
  );
  return lines.slice(start + 1, end === -1 ? lines.length : end);
}

/** @param {string} text */
const escapeRe = (text) =>
  text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

/**
 * The package.json fields this check reads.
 *
 * @typedef {{
 *   description: string,
 *   exports: Record<string, string | { default?: string, types?: string }>,
 *   version: string,
 * }} Manifest
 */

const readme = read(README);
const readmeDocument = parseMarkdown(readme);
/** @type {Manifest} */
const package_ = JSON.parse(read("package.json"));
const llms = read(LLMS);

/** 1. README title and section order. */
function checkReadmeSections() {
  if (readmeDocument.lines[0] !== README_TITLE) {
    fail(
      README,
      `first line is "${readmeDocument.lines[0] ?? ""}"`,
      `start the README with "${README_TITLE}"`,
    );
  }
  const sections = readmeDocument.lines
    .filter(
      (line, index) => !readmeDocument.inCode[index] && line.startsWith("## "),
    )
    .map((line) => line.slice(3));
  if (sections.join("\n") !== README_SECTIONS.join("\n")) {
    const missing = README_SECTIONS.filter((name) => !sections.includes(name));
    const extra = sections.filter((name) => !README_SECTIONS.includes(name));
    fail(
      README,
      `## sections are [${sections.join(", ")}]` +
        (missing.length > 0 ? `; missing [${missing.join(", ")}]` : "") +
        (extra.length > 0 ? `; unexpected [${extra.join(", ")}]` : ""),
      `use exactly these ## sections in this order: ${README_SECTIONS.join(", ")} (use ### for subsections)`,
    );
  }
}

/** 1. README install command and version line. */
function checkReadmeInstall() {
  const installLine =
    readmeDocument.lines.findIndex((line) => line.trim() === INSTALL_COMMAND) +
    1;
  if (installLine === 0 || installLine > FIRST_LINES) {
    fail(
      README,
      `"${INSTALL_COMMAND}" is ${installLine === 0 ? "missing" : `on line ${installLine}`}`,
      `put the install command within the first ${FIRST_LINES} lines`,
    );
  }
  // The version line sits in ## Install and names package.json "version", so a release PR keeps it true.
  const versions = section(readme, "Install").flatMap((line) => {
    const version = VERSION_LINE.exec(line)?.[1];
    return version === undefined ? [] : [version];
  });
  if (versions.length !== 1) {
    fail(
      README,
      `## Install has ${versions.length} version lines`,
      `add exactly one line after the install command: "These docs describe version ${package_.version}. If \`npm view ${PACKAGE} version\` prints an older version, install \`${PACKAGE}@canary\` or read the README inside your installed package."`,
    );
  } else if (versions[0] !== package_.version) {
    fail(
      README,
      `the ## Install version line says ${versions[0] ?? ""}, package.json version is ${package_.version}`,
      `change the version line to "These docs describe version ${package_.version}."`,
    );
  }
}

/** 1. README first permission check, Links block and footer. */
function checkReadmeBlocks() {
  const firstCheck = readmeDocument.fences.find(
    (fence) =>
      fence.info === "ts" && /\.(check|require)\(/.test(fence.body.join("\n")),
  );
  if (!firstCheck || firstCheck.line > FIRST_LINES) {
    fail(
      README,
      `the first \`\`\`ts example that calls check or require ${firstCheck ? `starts on line ${firstCheck.line}` : "is missing"}`,
      `start the Quick start permission check within the first ${FIRST_LINES} lines`,
    );
  }
  if (!readme.includes(`\n${LINKS_BLOCK}\n## License`)) {
    fail(
      README,
      "the ## Links block differs from the required text or is not right before ## License",
      "copy the exact Links block from LINKS_BLOCK in scripts/check-documentation.mjs",
    );
  }
  if (!readme.endsWith(`\n${FOOTER}`)) {
    fail(
      README,
      "the README does not end with the required footer",
      "end the README with the exact FOOTER text in scripts/check-documentation.mjs",
    );
  }
}

/** 2. One description everywhere. */
function checkDescription() {
  const { description } = package_;
  if (readmeDocument.lines[2] !== description) {
    fail(
      README,
      "line 3 differs from package.json description",
      `make README line 3 exactly: ${description}`,
    );
  }
  if (!llms.includes(`\n> ${description}\n`)) {
    fail(
      LLMS,
      "summary line differs from package.json description",
      `add the line "> ${description}" under the llms.txt title`,
    );
  }
  if (description.length > 160) {
    fail(
      "package.json",
      `description is ${description.length} characters`,
      "shorten the description to 160 characters or fewer",
    );
  }
}

/** 2. llms.txt ends with the Ecosystem block. */
function checkLlmsEnd() {
  if (!llms.endsWith(`\n${ECOSYSTEM_BLOCK}`)) {
    fail(
      LLMS,
      "llms.txt does not end with the required ## Ecosystem block",
      "end llms.txt with the exact ECOSYSTEM_BLOCK text in scripts/check-documentation.mjs",
    );
  }
}

/**
 * 3. Fenced code blocks carry a language tag; TypeScript is always plain `ts`, the only tag
 * scripts/extract-document-examples.mjs type-checks (both scripts share scripts/markdown.mjs).
 */
function checkFences() {
  FENCED_DOCS.forEach((file) => {
    parseMarkdown(read(file)).fences.forEach((fence) => {
      if (fence.lang === "")
        fail(
          `${file}:${fence.line}`,
          "fenced code block has no language tag",
          "add a language after the opening fence, e.g. ```ts or ```bash",
        );
      if (TS_LIKE.test(fence.lang) && fence.info !== "ts") {
        fail(
          `${file}:${fence.line}`,
          `TypeScript block tagged "${fence.info}" is not type-checked`,
          "tag it exactly ```ts (no attributes) so pnpm test:package type-checks it",
        );
      }
      if (!fence.closed)
        fail(
          `${file}:${fence.line}`,
          "fenced code block is never closed",
          "add the closing fence",
        );
    });
  });
}

/** @type {Map<string, Set<string>>} */
const anchorCache = new Map();
/** @param {string} path */
const anchorsFor = (path) => {
  const cached = anchorCache.get(path) ?? anchorsOf(read(path));
  anchorCache.set(path, cached);
  return cached;
};

/**
 * 4. One relative link resolves to a file and, for markdown, to a heading anchor.
 *
 * @param {string} file
 * @param {{ line: number, target: string }} link
 */
function checkLinkTarget(file, { line, target }) {
  const [pathPart = "", anchor] = target.split("#");
  const path =
    pathPart === "" ? file : normalize(join(dirname(file), pathPart));
  if (!existsSync(path)) {
    fail(
      `${file}:${line}`,
      `link ${target} points to a missing file`,
      "fix the path or link the GitHub URL for repo-only files",
    );
    return;
  }
  if (
    anchor !== undefined &&
    path.endsWith(".md") &&
    !anchorsFor(path).has(anchor)
  ) {
    fail(
      `${file}:${line}`,
      `link ${target} points to a missing anchor in ${path}`,
      `use one of the heading anchors in ${path}, or rename the heading`,
    );
  }
}

/** 4. Relative links and anchors resolve; link text describes the target. */
function checkLinks() {
  LINKED_DOCS.forEach((file) => {
    linksOf(read(file)).forEach((link) => {
      const { line, target, text } = link;
      if (/^(here|click here|this|link|this link)$/i.test(text.trim())) {
        fail(
          `${file}:${line}`,
          `link text "${text}" does not describe its target`,
          "name the target in the link text",
        );
      }
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("//"))
        return;
      checkLinkTarget(file, link);
    });
  });
}

checkReadmeSections();
checkReadmeInstall();
checkReadmeBlocks();
checkDescription();
checkLlmsEnd();
checkFences();
checkLinks();

// One TypeScript program over the entry points and every shipped source file.
const sourceFiles = execFileSync("git", ["ls-files", "src"], {
  encoding: "utf8",
})
  .split("\n")
  .filter(
    (path) =>
      path.endsWith(".ts") &&
      !/(^|\/)_generated\//.test(path) &&
      !/\.(test|spec)\.ts$/.test(path),
  );

/**
 * package.json "exports" subpath -> source file (dist/**.d.ts and dist/**.js map back to src/**.ts).
 *
 * @returns {Map<string, string>} source file to its shortest import label
 */
function entrySourcesOf() {
  /** @type {Map<string, string>} */
  const entrySources = new Map();
  Object.entries(package_.exports).forEach(([subpath, target]) => {
    if (subpath === "./package.json") return;
    const file =
      typeof target === "string"
        ? target
        : (target.types ?? target.default ?? "");
    const source = file
      .replace(/^\.\/dist\//, "src/")
      .replace(/^\.\//, "")
      .replace(/\.d\.ts$/, ".ts")
      .replace(/\.js$/, ".ts");
    if (!existsSync(source)) {
      fail(
        "package.json",
        `exports["${subpath}"] maps to ${source}, which does not exist`,
        "point the export at a file built from src/, or extend the mapping in scripts/check-documentation.mjs",
      );
      return;
    }
    const label = subpath === "." ? PACKAGE : `${PACKAGE}${subpath.slice(1)}`;
    const known = entrySources.get(source);
    if (known === undefined || label.length < known.length)
      entrySources.set(source, label);
  });
  return entrySources;
}

const entrySources = entrySourcesOf();
const program = ts.createProgram(
  [...new Set([...sourceFiles, ...entrySources.keys()])],
  {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    noEmit: true,
    skipLibCheck: true,
    strict: true,
    target: ts.ScriptTarget.ES2022,
    types: ["vite/client"],
  },
);
const checker = program.getTypeChecker();
/** @param {string} path */
const sourceFileOf = (path) => program.getSourceFile(resolve(path));
/** @param {ts.Node} node */
const where = (node) => {
  const file = node.getSourceFile();
  return `${relative(process.cwd(), file.fileName)}:${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
};

/** @typedef {{ name: string, test: (cell: string) => boolean }} ApiRow */

/** @param {ts.Symbol} symbol */
const isPublicMember = (symbol) =>
  symbol.name !== "prototype" &&
  !symbol.name.startsWith("#") &&
  !(symbol.declarations ?? []).some(
    (declaration) =>
      (ts.getCombinedModifierFlags(declaration) &
        (ts.ModifierFlags.Private | ts.ModifierFlags.Protected)) !==
      0,
  );

/**
 * The README rows a class export's public members need.
 *
 * @param {ts.Symbol} exported
 * @returns {ApiRow[]}
 */
function memberApiRows(exported) {
  const { flags, name } = exported;
  const target =
    flags & ts.SymbolFlags.Alias
      ? checker.getAliasedSymbol(exported)
      : exported;
  if (!(target.flags & ts.SymbolFlags.Class)) return [];
  return [
    ...checker.getPropertiesOfType(checker.getDeclaredTypeOfSymbol(target)),
    ...checker.getPropertiesOfType(checker.getTypeOfSymbol(target)),
  ]
    .filter(isPublicMember)
    .map((member) => {
      const pattern = new RegExp(
        `\`(?:${escapeRe(name)}\\.)?${escapeRe(member.name)}[(<\`]`,
      );
      return {
        name: `${name}.${member.name}`,
        test: (cell) => pattern.test(cell),
      };
    });
}

/**
 * The README rows one export needs: itself and, for a class, its public members.
 *
 * @param {ts.Symbol} exported
 * @param {string} label
 * @returns {ApiRow[]}
 */
function exportApiRows(exported, label) {
  const { name } = exported;
  if (name === "default")
    return [
      {
        name: `${label} default export`,
        test: (cell) => cell.includes(`\`${label}\``),
      },
    ];
  const sub = label === PACKAGE ? "" : label.slice(PACKAGE.length);
  const named = new RegExp(`\`(?:new\\s+)?${escapeRe(name)}[\\s(<\`]`);
  return [
    {
      name: sub === "" ? name : `${name} from ${sub}`,
      test: (cell) =>
        named.test(cell) &&
        (sub === "" ||
          cell.includes(`\`${sub}\``) ||
          cell.includes(`\`${label}\``)),
    },
    ...memberApiRows(exported),
  ];
}

/**
 * 5. The public exports and members each entry point needs in the README API table.
 *
 * @returns {ApiRow[]}
 */
function requirements() {
  return [...entrySources].flatMap(([source, label]) => {
    const sourceFile = sourceFileOf(source);
    const moduleSymbol = sourceFile && checker.getSymbolAtLocation(sourceFile);
    if (!moduleSymbol) {
      fail(
        source,
        `the TypeScript program has no module for ${label}`,
        "fix the entry path in package.json exports or the program in scripts/check-documentation.mjs",
      );
      return [];
    }
    return checker
      .getExportsOfModule(moduleSymbol)
      .flatMap((exported) => exportApiRows(exported, label));
  });
}

/** @param {string} line */
const firstCell = (line) => line.split("|")[1] ?? "";

/**
 * 5. Every public export is in the README API table (first column), linked to docs/API.md.
 *
 * @param {ApiRow[]} required
 */
function checkApiTable(required) {
  const apiRows = section(readme, "API").filter((line) => line.startsWith("|"));
  required.forEach(({ name, test }) => {
    const row = apiRows.find((line) => test(firstCell(line)));
    if (!row) {
      fail(
        README,
        `public export ${name} is missing from the ## API table`,
        `add a row for ${name} to the README ## API table (name it in the first column, in backticks)`,
      );
    } else if (!/\]\(\.\/docs\/API\.md#[^)]+\)/.test(row)) {
      fail(
        README,
        `the ## API row for ${name} does not link into docs/API.md`,
        `link the row to its ./docs/API.md#anchor reference`,
      );
    }
  });
}

const required = requirements();
checkApiTable(required);

// 6. Every error the shipped source can throw is in the README errors table. Messages are
// resolved from the AST: literals, + and template concatenation, module-level string or
// regex constants, String(...), and parameters of a helper whose every call site passes a
// literal. Anything else fails, so a new error cannot ship undocumented.
const errorRows = section(readme, "Errors and fixes")
  .filter((line) => line.startsWith("|"))
  .join("\n");
/**
 * @param {ts.Node} node
 * @param {string} why
 */
const unresolved = (node, why) =>
  fail(
    where(node),
    `cannot resolve the thrown error (${why})`,
    "document it in the README ## Errors and fixes table with a literal message, or extend section 6 of scripts/check-documentation.mjs",
  );
const sources = sourceFiles.flatMap((path) => {
  const file = sourceFileOf(path);
  return file ? [file] : [];
});

/**
 * The innermost function around `node`.
 *
 * @param {ts.Node} node
 * @returns {ts.SignatureDeclaration | undefined}
 */
function functionScope(node) {
  /** @type {ts.Node | undefined} the source file has no parent */
  const parent = node.parent;
  if (parent === undefined) return;
  return ts.isFunctionLike(parent) ? parent : functionScope(parent);
}

/** @param {ts.SignatureDeclaration} fn */
const functionName = (fn) => {
  if (ts.isFunctionDeclaration(fn) && fn.name) return fn.name.text;
  if (ts.isVariableDeclaration(fn.parent) && ts.isIdentifier(fn.parent.name))
    return fn.parent.name.text;
  return;
};

/**
 * True when `node` is the name a declaration, import, export or property access introduces.
 *
 * @param {ts.Node} node
 */
const isDeclaredName = (node) => {
  const { parent } = node;
  return (
    ((ts.isFunctionDeclaration(parent) || ts.isVariableDeclaration(parent)) &&
      parent.name === node) ||
    ts.isImportSpecifier(parent) ||
    ts.isExportSpecifier(parent) ||
    (ts.isPropertyAccessExpression(parent) && parent.name === node)
  );
};

/** @typedef {{ call: ts.CallExpression | undefined, node: ts.Node }} Reference */

/**
 * Every reference to an identifier name across the sources: { call?: CallExpression, node }.
 *
 * @param {string} name
 * @returns {Reference[]}
 */
function referencesOf(name) {
  /** @type {Reference[]} */
  const found = [];
  /** @param {ts.Node} node */
  const visit = (node) => {
    if (ts.isIdentifier(node) && node.text === name && !isDeclaredName(node)) {
      const call =
        ts.isCallExpression(node.parent) && node.parent.expression === node
          ? node.parent
          : undefined;
      found.push({ call, node });
    }
    ts.forEachChild(node, visit);
  };
  sources.forEach(visit);
  return found;
}

/**
 * Module-level `const NAME = "..." | /.../` in the file of `node`.
 *
 * @param {ts.Node} node
 * @param {string} name
 * @returns {string | undefined}
 */
function moduleConstant(node, name) {
  const initializer = node
    .getSourceFile()
    .statements.filter((statement) => ts.isVariableStatement(statement))
    .flatMap((statement) => [...statement.declarationList.declarations])
    .find(
      (declaration) =>
        ts.isIdentifier(declaration.name) &&
        declaration.name.text === name &&
        declaration.initializer,
    )?.initializer;
  if (initializer === undefined) return;
  if (ts.isStringLiteralLike(initializer)) return initializer.text;
  if (ts.isRegularExpressionLiteral(initializer)) return initializer.text;
  return;
}

/** @param {string[][]} lists */
const cross = (lists) =>
  lists.reduce(
    (accumulator, list) =>
      accumulator.flatMap((prefix) => list.map((item) => prefix + item)),
    [""],
  );

/** @typedef {string[] | { param: string } | { reason: string }} Resolved */

/**
 * The value of an identifier: from the environment, a parameter marker, or a module constant.
 *
 * @param {ts.Identifier} expr
 * @param {Map<string, string>} environment
 * @returns {Resolved}
 */
function resolveIdentifier(expr, environment) {
  const known = environment.get(expr.text);
  if (known !== undefined) return [known];
  const fn = functionScope(expr);
  if (
    fn?.parameters.some(
      (parameter) =>
        ts.isIdentifier(parameter.name) && parameter.name.text === expr.text,
    )
  )
    return { param: expr.text };
  const constant = moduleConstant(expr, expr.text);
  return constant === undefined
    ? {
        reason: `\`${expr.text}\` is not a literal, a module constant, or a helper parameter`,
      }
    : [constant];
}

/**
 * The parts a concatenation joins, or undefined for any other expression.
 *
 * @param {ts.Expression} expr
 * @returns {(string | ts.Expression)[] | undefined}
 */
function concatenatedParts(expr) {
  if (ts.isTemplateExpression(expr))
    return [
      expr.head.text,
      ...expr.templateSpans.flatMap((span) => [
        span.expression,
        span.literal.text,
      ]),
    ];
  if (
    ts.isBinaryExpression(expr) &&
    expr.operatorToken.kind === ts.SyntaxKind.PlusToken
  )
    return [expr.left, expr.right];
  return;
}

/**
 * Possible string values of `expr`, or a { param } / { reason } marker.
 *
 * @param {ts.Expression} expr
 * @param {Map<string, string>} environment
 * @returns {Resolved}
 */
function resolveText(expr, environment) {
  if (ts.isParenthesizedExpression(expr))
    return resolveText(expr.expression, environment);
  if (ts.isStringLiteralLike(expr)) return [expr.text];
  if (ts.isRegularExpressionLiteral(expr)) return [expr.text];
  const [onlyArgument] = ts.isCallExpression(expr) ? expr.arguments : [];
  if (
    ts.isCallExpression(expr) &&
    ts.isIdentifier(expr.expression) &&
    expr.expression.text === "String" &&
    expr.arguments.length === 1 &&
    onlyArgument !== undefined
  ) {
    return resolveText(onlyArgument, environment);
  }
  if (ts.isIdentifier(expr)) return resolveIdentifier(expr, environment);
  const parts = concatenatedParts(expr);
  if (parts === undefined)
    return { reason: `\`${expr.getText()}\` is not a literal message` };
  const values = parts.map((part) =>
    typeof part === "string" ? [part] : resolveText(part, environment),
  );
  const marker = values.find((value) => !Array.isArray(value));
  return marker ?? cross(values.filter((value) => Array.isArray(value)));
}

/**
 * The messages `expr` takes at one call site of its helper.
 *
 * @param {ts.Expression} expr
 * @param {string[]} parameters
 * @param {ts.CallExpression} call
 */
function resolveAtCall(expr, parameters, call) {
  /** @type {Map<string, string>} */
  const environment = new Map();
  parameters.forEach((parameter, index) => {
    const argument = call.arguments[index];
    if (argument && ts.isStringLiteralLike(argument))
      environment.set(parameter, argument.text);
  });
  return resolveText(expr, environment);
}

/**
 * The messages `expr` takes across every call site of its helper `name`.
 *
 * @param {ts.Expression} expr
 * @param {{ name: string, parameters: string[] }} helper
 * @param {Reference[]} references
 * @returns {string[] | { reason: string }}
 */
function resolveAtEveryCall(expr, { name, parameters }, references) {
  const calls = references.flatMap(({ call }) => (call ? [call] : []));
  /** @type {Set<string>} */
  const messages = new Set();
  const failure = calls
    .map((call) => ({ call, value: resolveAtCall(expr, parameters, call) }))
    .find(({ value }) => {
      if (!Array.isArray(value)) return true;
      value.forEach((message) => messages.add(message));
      return false;
    });
  if (failure === undefined || Array.isArray(failure.value))
    return [...messages];
  return {
    reason:
      "param" in failure.value
        ? `${where(failure.call)} passes a non-literal \`${failure.value.param}\` to \`${name}\``
        : failure.value.reason,
  };
}

/**
 * Resolve a message, expanding helper parameters from every call site's literal argument.
 *
 * @param {ts.Expression} expr
 * @returns {string[] | { reason: string }}
 */
function resolveMessage(expr) {
  const first = resolveText(expr, new Map());
  if (Array.isArray(first) || "reason" in first) return first;
  const fn = functionScope(expr);
  const name = fn && functionName(fn);
  if (!fn || !name)
    return {
      reason: `parameter \`${first.param}\` belongs to an anonymous function`,
    };
  const parameters = fn.parameters.map((parameter) =>
    ts.isIdentifier(parameter.name) ? parameter.name.text : "",
  );
  const references = referencesOf(name);
  const loose = references.find((reference) => !reference.call);
  if (loose)
    return {
      reason: `\`${name}\` is passed as a value at ${where(loose.node)}, so its message parameters cannot be resolved`,
    };
  if (references.length === 0)
    return {
      reason: `\`${name}\` has no call site to resolve \`${first.param}\` from`,
    };
  return resolveAtEveryCall(expr, { name, parameters }, references);
}

/** @param {ts.NewExpression | ts.CallExpression} node */
const calleeName = (node) => {
  if (ts.isIdentifier(node.expression)) return node.expression.text;
  if (ts.isPropertyAccessExpression(node.expression))
    return node.expression.name.text;
  return;
};

/**
 * A ConvexError with a `{ code }` object: the code has a row in the errors table.
 *
 * @param {ts.NewExpression} node
 * @param {ts.ObjectLiteralExpression} data
 */
function checkErrorCode(node, data) {
  const code = data.properties
    .filter((property) => ts.isPropertyAssignment(property))
    .find(
      (property) =>
        (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) &&
        property.name.text === "code",
    );
  if (!code || !ts.isStringLiteralLike(code.initializer)) {
    unresolved(node, "ConvexError data has no top-level literal `code`");
    return;
  }
  const { text } = code.initializer;
  if (!errorRows.includes(`"${text}"`) && !errorRows.includes(`\`${text}\``)) {
    fail(
      README,
      `ConvexError code ${text} (${where(node)}) is missing from the ## Errors and fixes table`,
      `add a row for code "${text}" with its data shape, cause, and fix`,
    );
  }
}

/**
 * Every message a thrown error can carry has a row in the errors table.
 *
 * @param {ts.Node} node
 * @param {string[] | { reason: string }} messages
 * @param {string} label
 */
function checkMessages(node, messages, label) {
  if (!Array.isArray(messages)) {
    unresolved(node, messages.reason);
    return;
  }
  messages.forEach((message) => {
    if (!errorRows.includes(`\`${message}\``))
      fail(
        README,
        `${label} "${message}" (${where(node)}) is missing from the ## Errors and fixes table`,
        `add a row with \`${message}\`, its cause, and its fix`,
      );
  });
}

let errorCount = 0;

/** @param {ts.NewExpression} node */
function checkConvexError(node) {
  errorCount++;
  const [data] = node.arguments ?? [];
  if (data && ts.isObjectLiteralExpression(data)) checkErrorCode(node, data);
  else if (data)
    checkMessages(node, resolveMessage(data), "ConvexError message");
  else unresolved(node, "ConvexError without data");
}

/** @param {ts.ThrowStatement} node */
function checkThrow(node) {
  const thrown = node.expression;
  const constructed =
    (ts.isNewExpression(thrown) || ts.isCallExpression(thrown)) &&
    calleeName(thrown);
  // A thrown ConvexError is checked as a `new ConvexError` expression.
  if (constructed === "ConvexError") return;
  if (!constructed) {
    unresolved(
      node,
      `\`throw ${thrown.getText()}\` does not construct an error in place`,
    );
    return;
  }
  errorCount++;
  const [message] =
    ts.isNewExpression(thrown) || ts.isCallExpression(thrown)
      ? (thrown.arguments ?? [])
      : [];
  const messages = message
    ? resolveMessage(message)
    : { reason: `${constructed} without a message` };
  checkMessages(node, messages, `thrown ${constructed}`);
}

/** 6. Visit every shipped source for thrown errors. */
function checkErrors() {
  /** @param {ts.Node} node */
  const visit = (node) => {
    if (ts.isNewExpression(node) && calleeName(node) === "ConvexError")
      checkConvexError(node);
    if (ts.isThrowStatement(node)) checkThrow(node);
    ts.forEachChild(node, visit);
  };
  sources.forEach(visit);
}

/** 7. No links to the old company domain in any tracked text file. */
function checkOldDomain() {
  execFileSync("git", ["ls-files"], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean)
    .forEach((path) => {
      if (!existsSync(path)) return;
      const buffer = readFileSync(path);
      if (buffer.includes(0)) return;
      buffer
        .toString("utf8")
        .split("\n")
        .forEach((line, index) => {
          if (OLD_DOMAIN.test(line))
            fail(
              `${path}:${index + 1}`,
              "mentions the old vllnt company domain",
              "replace it with the matching https://vllnt.com URL",
            );
        });
    });
}

checkErrors();
checkOldDomain();

if (errors.length > 0) {
  errors.forEach((error) => {
    console.error(error);
  });
  console.error(`check-docs: ${errors.length} problem(s)`);
  process.exitCode = 1;
} else {
  console.info(
    `OK    docs: ${README_SECTIONS.length} README sections, ${required.length} public exports and members, ${errorCount} thrown errors, links, and fixed blocks match`,
  );
}
