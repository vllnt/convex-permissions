import console from "node:console";
import { readFileSync } from "node:fs";
import process from "node:process";
import { setTimeout as sleep } from "node:timers/promises";

// Requests every external URL in the shipped docs and fails on any non-2xx/3xx answer.
// Needs network, so it runs as its own CI job (Links) and stays out of `pnpm lint`.
// npmjs.com answers 403 to every scripted request; confirm the package with `npm view` instead.

const FILES = ["README.md", "docs/API.md", "llms.txt", "CHANGELOG.md"];
const EXEMPT_HOSTS = [/(^|\.)npmjs\.com$/];
const TIMEOUT_MS = 15_000;
const RETRIES = 2;
const BACKOFF_MS = 1000;
const MAX_RETRY_AFTER_MS = 10_000;
const HEADERS = {
  accept: "*/*",
  "user-agent": "Mozilla/5.0 (compatible; docs-link-check)",
};

/** @type {Map<string, Set<string>>} each URL and the files that name it */
const urls = new Map();
FILES.forEach((file) => {
  const text = readFileSync(file, "utf8");
  [...text.matchAll(/https?:\/\/[^\s)<>"'`\]]+/g)].forEach(([match]) => {
    const url = match.replace(/[.,;:]+$/, "");
    const files = urls.get(url) ?? new Set();
    files.add(file);
    urls.set(url, files);
  });
});

/** @param {number} status */
const ok = (status) => status >= 200 && status < 400;

/**
 * A Retry-After header in milliseconds: seconds or an HTTP date.
 *
 * @param {string | null} header
 * @returns {number | undefined}
 */
function retryAfter(header) {
  if (header === null) return;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return seconds * 1000;
  const date = Date.parse(header) - Date.now();
  return Number.isFinite(date) ? date : undefined;
}

/**
 * One request; returns { status, retryAfterMs }, or throws on network error / timeout.
 *
 * @param {string} url
 * @param {string} method
 */
async function request(url, method) {
  const response = await globalThis.fetch(url, {
    headers: HEADERS,
    method,
    redirect: "follow",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  await response.body?.cancel();
  const retryAfterMs = retryAfter(response.headers.get("retry-after"));
  return { retryAfterMs, status: response.status };
}

/**
 * The reason a request threw: the network error code, or the error name.
 *
 * @param {unknown} error
 * @returns {string}
 */
function failureOf(error) {
  if (!(error instanceof Error)) return String(error);
  const { cause, name } = error;
  const code =
    typeof cause === "object" && cause !== null && "code" in cause
      ? cause.code
      : undefined;
  return code === undefined || code === null ? name : String(code);
}

/**
 * One attempt: a final status, or the wait before the next attempt.
 *
 * @param {string} url
 * @param {number} attempt
 * @returns {Promise<{ done: boolean, last: number | string, wait: number }>}
 */
async function attemptOnce(url, attempt) {
  const wait = BACKOFF_MS * (attempt + 1);
  try {
    const head = await request(url, "HEAD");
    if (ok(head.status)) return { done: true, last: head.status, wait };
    const get = await request(url, "GET");
    if (ok(get.status) || (get.status < 500 && get.status !== 429))
      return { done: true, last: get.status, wait };
    const retryAfter =
      get.status === 429 && get.retryAfterMs !== undefined
        ? Math.min(Math.max(get.retryAfterMs, 0), MAX_RETRY_AFTER_MS)
        : wait;
    return { done: false, last: get.status, wait: retryAfter };
  } catch (error) {
    return { done: false, last: failureOf(error), wait };
  }
}

/**
 * The status of `url`, retried on 5xx, 429 and network errors.
 *
 * @param {string} url
 * @param {number} [attempt]
 * @returns {Promise<number | string>}
 */
async function statusOf(url, attempt = 0) {
  const { done, last, wait } = await attemptOnce(url, attempt);
  if (done || attempt >= RETRIES) return last;
  await sleep(wait);
  return statusOf(url, attempt + 1);
}

const results = await Promise.all(
  [...urls.keys()].map(async (url) => {
    const host = new URL(url).hostname;
    if (EXEMPT_HOSTS.some((pattern) => pattern.test(host)))
      return { status: "exempt", url };
    return { status: await statusOf(url), url };
  }),
);

let failures = 0;
results
  .sort((a, b) => a.url.localeCompare(b.url))
  .forEach(({ status, url }) => {
    const passed =
      status === "exempt" || (typeof status === "number" && ok(status));
    if (!passed) failures++;
    console.info(
      `${passed ? "OK  " : "FAIL"}  ${String(status).padEnd(6)} ${url}  (${[...(urls.get(url) ?? [])].join(", ")})`,
    );
  });
if (failures > 0) {
  console.error(
    `check-links: ${failures} URL(s) failed; fix or remove each FAIL link above`,
  );
  process.exitCode = 1;
} else {
  console.info(
    `OK    links: ${results.length} external URLs answered 2xx/3xx or are exempt`,
  );
}
