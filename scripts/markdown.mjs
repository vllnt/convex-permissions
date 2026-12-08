// Fenced-code parsing shared by check-documentation.mjs and extract-document-examples.mjs, so both
// scripts agree on what a code block is. Follows CommonMark fences: ``` or ~~~, three or
// more, any indentation; a block closes on the same character, at least as long, with
// nothing after it. A block left open runs to the end of the file.

/** Tags that mean TypeScript. Docs must spell them as plain `ts` so every one is type-checked. */
export const TS_LIKE = /^(ts|typescript|tsx|mts|cts)$/i;

/** @typedef {{ line: number, info: string, lang: string, body: string[], closed: boolean }} Fence */
/** @typedef {Fence & { indent: number, marker: string }} OpenFence */

/**
 * The fence a line opens, or undefined.
 *
 * @param {string} line
 * @param {number} index
 * @returns {OpenFence | undefined}
 */
function openingFence(line, index) {
  const [, indent = "", marker = "", rest = ""] =
    /^(\s*)(`{3,}|~{3,})(.*)$/.exec(line) ?? [];
  // A backtick fence's info string cannot contain a backtick (CommonMark).
  if (marker === "" || (marker.startsWith("`") && rest.includes("`"))) return;
  const info = rest.trim();
  return {
    body: [],
    closed: false,
    indent: indent.length,
    info,
    lang: info.split(/\s+/)[0] ?? "",
    line: index + 1,
    marker,
  };
}

/**
 * True when `line` closes `open`.
 *
 * @param {string} line
 * @param {OpenFence} open
 */
function closes(line, open) {
  const marker = /^\s*(`{3,}|~{3,})\s*$/.exec(line)?.[1];
  return (
    marker !== undefined &&
    marker.startsWith(open.marker.charAt(0)) &&
    marker.length >= open.marker.length
  );
}

/**
 * @param {string} text
 * @returns {{ lines: string[], inCode: boolean[], fences: Fence[] }}
 */
export function parseMarkdown(text) {
  const lines = text.replaceAll("\r\n", "\n").split("\n");
  /** @type {boolean[]} */
  const inCode = [];
  /** @type {OpenFence[]} */
  const fences = [];
  /** @type {OpenFence | undefined} */
  let open;
  lines.forEach((line, index) => {
    if (open === undefined) {
      open = openingFence(line, index);
      if (open !== undefined) fences.push(open);
      inCode.push(open !== undefined);
      return;
    }
    inCode.push(true);
    if (closes(line, open)) {
      open.closed = true;
      open = undefined;
      return;
    }
    // Drop up to the fence's own indentation, as CommonMark does.
    open.body.push(line.replace(new RegExp(`^ {0,${open.indent}}`), ""));
  });
  const publicFences = fences.map(({ body, closed, info, lang, line }) => ({
    body,
    closed,
    info,
    lang,
    line,
  }));
  return { fences: publicFences, inCode, lines };
}
