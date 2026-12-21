![Turnweave. Call five failed, two additional calls followed and total tool time went from 5 to 14.8 seconds.](docs/turnweave.svg)

# Turnweave

**Compare two AI agent runs, tool call by tool call.** Drop two JSON traces into a single offline HTML file or check the same traces in CI. Zero runtime dependencies. No API keys. MIT licensed.

A coding agent completes a task twice. The second run spends nearly three times as long in tools. What happened?

In the included demo, call 5 changes the test suite from `cart` to `all`. It fails, the agent reads a log, then retries with a longer timeout. Turnweave aligns the remaining calls so the retry doesn't make every later step look different.

## Try it in 30 seconds

1. Download and extract this repository. Open [turnweave.html](turnweave.html) locally in a modern browser. On GitHub, use **Download raw file** to get the HTML.
2. Select **Next difference** to inspect the log read and the retry. Switch on **Differences only** to hide the seven unchanged calls in the log.
3. Import [claude.json](examples/claude.json) as the baseline and [chat.json](examples/chat.json) as the candidate. The example tools have identical inputs and one different status.
4. Choose **Export summary** to get counts, timings, row positions and change categories without names, arguments, filenames or result bodies.

All examples use synthetic data. The offline viewer keeps input in memory. Anyone looking at the inspector can see argument values.

## Catch a regression in CI

Run from the repository root with Node.js 20 or newer. No install step is needed.

```sh
npm run demo
node src/cli.js examples/baseline.json examples/candidate.json --json
```

The following check intentionally exits with code 1. The candidate made ten calls, had one error and spent 14,800 ms in tools.

```sh
node src/cli.js examples/baseline.json examples/candidate.json --max-calls 9 --max-errors 0 --max-ms 10000
```

| Option | Maximum allowed |
| --- | --- |
| `--max-calls` | Candidate tool calls |
| `--max-errors` | Candidate calls marked as errors |
| `--max-pending` | Candidate calls without a result |
| `--max-ms` | Sum of candidate durations, in milliseconds. Missing timing fails this check. |
| `--max-differences` | Changed, added and removed rows combined |

Limits are inclusive. With no limits the CLI only reports. Exit 0 means pass, 1 means a breached limit and 2 means invalid input or usage. Add `--json` for a machine-readable summary. Keep real traces in the ignored `traces/` folder.

## Embed the comparison

```js
import {compare, evaluate, summary} from './src/index.js';

const run = suite => ({
  steps: [{name: 'tests.run', args: {suite}, status: 'ok', ms: 500}]
});
const diff = compare(run('cart'), run('all'));
console.log(diff.first);                             // 1
console.log(diff.rows[0].changes);                   // ['args']
console.log(evaluate(diff, {differences: 0}));       // ['differences 1 exceeds 0']
console.log(summary(diff));                         // excludes argument values
```

You can also install the local package from another project with `npm install ../turnweave` and import from `turnweave`. The raw return value of `compare` contains inputs. Use `summary` when sharing and review timing and usage metadata first.

## Where the comparison stops

Turnweave compares ordered tool names, JSON arguments and reported statuses. It ignores prose, result bodies and duration changes when classifying a row. Two matching traces can still produce different answers. Parallel calls use request order. Repeated calls with identical inputs can have more than one valid alignment.

See the [format guide](docs/format.md) for adapters, timing, validation and scoring. The [contribution guide](CONTRIBUTING.md) includes development commands and starter projects.

Independent open-source project. No vendor affiliation or endorsement.
