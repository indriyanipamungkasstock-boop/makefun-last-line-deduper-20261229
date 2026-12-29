# Last-Line Deduper — fastest Node 22 dedup

[![make.fun · u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133/indriyanipamungkasstock-boop/makefun-last-line-deduper-20261229/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133/indriyanipamungkasstock-boop/makefun-last-line-deduper-20261229/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133)

Entry for the [make.fun bounty "Last-Line Deduper: fastest Node 22 dedup"](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133): collapse duplicate lines keeping each line's **last** occurrence, in the order of those last occurrences, with as little CPU time as possible.

## What it does

Reads the single file in `/input/<id>.in` and writes the deduplicated text to `/output/<id>.out`:

- For each distinct line, exactly one copy is kept: the copy at the line's **last** occurrence.
- Kept lines are written in the order of those last occurrences.
- Lines are compared byte-exactly: no trimming, no case folding, no Unicode normalisation. A line ends at LF and nowhere else (U+2028, U+2029, U+0085, vertical tab and form feed are ordinary characters).
- Every kept line is written with its own bytes and ended by one LF, the last one too.

## How it is fast

`main.ts` (Node.js 22, built-in modules only) works on the raw bytes, never decoding the file to a string:

1. The file is read once as a `Buffer`.
2. Lines are walked **backwards** from the end of the buffer, finding each LF with a plain backward byte scan — so the first copy met of a line *is* its last occurrence, and no second pass is needed.
3. Seen lines live in a hand-rolled open-addressing hash table keyed by a 32-bit FNV-1a hash (seeded with the line length, finished with an avalanche) plus the line length. Every candidate is verified with a full byte comparison (`Buffer.compare`, native memcmp), so the planted 32-bit hash collisions in the hidden tests cannot fool it — and lines such as `__proto__`, `constructor` or `7` are handled exactly, unlike a plain-object lookup.
4. Kept lines are recorded as `(start, length)` pairs and assembled into the output with a single copy pass.

No subprocess is started and no compiled code is loaded: built-in modules only.

## Run

```sh
node main.ts
```

The grader runs it with no arguments: it lists `/input` to find the one `<id>.in` file and writes `/output/<id>.out`. Outside a container, `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` may point at those directories instead.

## Local check

With the competition kit unpacked next to the repository:

```sh
node kit/cli/makefun.mjs grade-local --kit kit --bot repo --driver process
```

Result on the public examples: 6/6 cases passed, 100/100 points.

## License

MIT — see [LICENSE](LICENSE).
