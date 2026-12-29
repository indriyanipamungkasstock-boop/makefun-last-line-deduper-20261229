// Last-Line Deduper: fastest Node 22 dedup.
//
// Task: read one UTF-8 text file, write it back keeping exactly one copy
// of every distinct line -- the copy at the line's LAST occurrence -- in
// the order of those last occurrences. Lines are compared byte-exactly
// (no trimming, no case folding, no Unicode normalisation); a line ends
// at LF and nowhere else (U+2028 / U+2029 / U+0085 / VT / FF are ordinary
// characters); every line, including the last, ends with one LF.
//
// Speed plan (the whole run is timed, Node.js start included):
//   * read the file once as a Buffer, never decode it to a string;
//   * walk the lines backwards from the end of the buffer, finding each
//     LF with a plain backward byte scan (a native lastIndexOf per line
//     costs more in call overhead than the scan itself on short lines),
//     so the first line met for a given content IS its last occurrence;
//   * keep seen lines in a hand-rolled open-addressing hash table keyed
//     by a 32-bit FNV-1a hash plus the line length, and verify every
//     candidate with a full byte comparison (Buffer.compare, native
//     memcmp) -- a hash alone would be fooled by the planted collisions
//     in the hidden tests, and a plain object / Map would mishandle
//     lines such as "__proto__", "constructor" or "7";
//   * record the kept lines as (start, length) pairs and assemble the
//     output with one buffer copy pass at the end.
// No subprocess is started, no compiled code is loaded: node:fs only.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

// The grader mounts one input file in /input and expects one output file
// in /output; outside a container the kit hands those directories over
// as MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR. The id changes per test,
// so the input directory is listed to find the file.
const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const inName = readdirSync(inputDir).find((x) => x.endsWith(".in"));
const id = inName.slice(0, -3);
const buf = readFileSync(inputDir + "/" + inName);
const n = buf.length;

// 32-bit FNV-1a over buf[s..e), seeded with the line length and finished
// with a short avalanche so the low bits used for table indexing are
// well mixed even for lines that share long prefixes. Fast enough per
// byte that the hash is a small share of the run; the avalanche keeps
// probe chains short. The hash is inlined in the walk below (it is only
// used there), which keeps the hot loop tight.

// ---- Seen-line table: open addressing, linear probing -----------------
// Three parallel arrays, one slot per line met so far. A slot is empty
// while its start is -1. The stored start points into `buf`, so a
// candidate is verified against the original bytes, never a copy.
let tCap = 1 << 20;
let tMask = tCap - 1;
let tHash = new Uint32Array(tCap);
let tStart = new Int32Array(tCap).fill(-1);
let tLen = new Int32Array(tCap);
let tCount = 0;

function growTable() {
  const oldHash = tHash;
  const oldStart = tStart;
  const oldLen = tLen;
  tCap <<= 1;
  tMask = tCap - 1;
  tHash = new Uint32Array(tCap);
  tStart = new Int32Array(tCap).fill(-1);
  tLen = new Int32Array(tCap);
  for (let i = 0; i < oldStart.length; i++) {
    const os = oldStart[i];
    if (os === -1) continue;
    let j = oldHash[i] & tMask;
    while (tStart[j] !== -1) j = (j + 1) & tMask;
    tHash[j] = oldHash[i];
    tStart[j] = os;
    tLen[j] = oldLen[i];
  }
}

// ---- Kept lines, in reverse output order ------------------------------
// ks[i] / kl[i] is the i-th line found while walking backwards, i.e. the
// kept line whose last occurrence is i-th from the end of the file.
let kCap = 1 << 20;
let ks = new Int32Array(kCap);
let kl = new Int32Array(kCap);
let kept = 0;

// ---- Backward walk -----------------------------------------------------
// `pos` is one past the LF that ends the line being examined. The line
// content is buf[start .. pos-1). The file ends with one LF and holds
// no empty line, but the loop is written to cope with either anyway.
let pos = n;
while (pos > 0) {
  // Scan down from pos-2 to the previous LF; the line is [start, pos-1).
  let i = pos - 2;
  while (i >= 0 && buf[i] !== 10) i--;
  const start = i + 1;
  const e = pos - 1;
  const len = e - start;
  let h = 0x811c9dc5 ^ len;
  for (let k = start; k < e; k++) {
    h ^= buf[k];
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h >>>= 0;

  // Probe: an empty slot means first sight (keep it); a slot with the
  // same hash and length is checked byte for byte; anything else is a
  // collision to step past, never a match.
  let j = h & tMask;
  for (;;) {
    const os = tStart[j];
    if (os === -1) {
      if (tCount + 1 > (tCap * 7) / 10) {
        growTable();
        j = h & tMask;
        continue;
      }
      tHash[j] = h;
      tStart[j] = start;
      tLen[j] = len;
      tCount++;
      if (kept === kCap) {
        kCap <<= 1;
        const nks = new Int32Array(kCap);
        const nkl = new Int32Array(kCap);
        nks.set(ks);
        nkl.set(kl);
        ks = nks;
        kl = nkl;
      }
      ks[kept] = start;
      kl[kept] = len;
      kept++;
      break;
    }
    if (
      tHash[j] === h &&
      tLen[j] === len &&
      buf.compare(buf, os, os + len, start, e) === 0
    ) {
      break; // duplicate: an earlier copy is already kept further down
    }
    j = (j + 1) & tMask;
  }
  pos = start;
}

// ---- Assemble and write the output -------------------------------------
// Kept lines were found last-occurrence-first, so they are stored in
// reverse output order: emit them from the last stored to the first.
// Each line is copied with its own bytes and one LF, the last one too.
let total = 0;
for (let i = 0; i < kept; i++) total += kl[i] + 1;
const out = Buffer.allocUnsafe(total);
let w = 0;
for (let i = kept - 1; i >= 0; i--) {
  const s = ks[i];
  const l = kl[i];
  buf.copy(out, w, s, s + l);
  w += l;
  out[w++] = 10;
}
writeFileSync(outputDir + "/" + id + ".out", out);
