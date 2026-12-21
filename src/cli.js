#!/usr/bin/env node
import {readFileSync, statSync} from 'node:fs';
import {parseArgs} from 'node:util';
import {compare, evaluate, summary} from './index.js';

const keys = ['calls', 'errors', 'pending', 'differences', 'ms'];
const help = `Usage: turnweave BASE.json NEXT.json [--json] [--max-calls N] [--max-errors N]
                 [--max-pending N] [--max-differences N] [--max-ms N]
Exit 0 for pass, 1 for a failed limit, 2 for invalid input.`;

function read(file) {
  let raw;
  try {
    const info = statSync(file);
    if (info.isFile() && info.size <= 8 * 1024 ** 2) raw = readFileSync(file, 'utf8');
  } catch { /* Avoid printing private paths. */ }
  if (!raw) throw Error('Expected a readable, nonempty JSON file up to 8 MiB');
  try { return JSON.parse(raw); }
  catch { throw Error('Invalid JSON'); }
}

function run() {
  const options = {json: {type: 'boolean'}, help: {type: 'boolean', short: 'h'}};
  for (const k of keys) options['max-' + k] = {type: 'string'};
  const {values, positionals} = parseArgs({allowPositionals: true, options});
  if (values.help) return console.log(help);
  if (positionals.length !== 2) throw Error(help);
  const limits = {};
  for (const key of keys) {
    const v = values['max-' + key];
    if (v === undefined) continue;
    if (!/^\d+$/.test(v)) throw Error('Limits must be non-negative integers');
    limits[key] = Number(v);
  }
  const report = compare(...positionals.map(read));
  const failures = evaluate(report, limits);
  if (values.json) console.log(JSON.stringify({...summary(report), failures}, null, 2));
  else {
    console.log('Turnweave  /  baseline → candidate');
    for (const k of ['calls', 'errors', 'pending', 'ms']) {
      console.log(k.padEnd(12), report.baseline[k] ?? '?', '→', report.candidate[k] ?? '?');
    }
    console.log('Differences:', report.differences, ' | First aligned row:', report.first ?? 'none');
    for (const f of failures) console.error('FAIL:', f);
  }
  process.exitCode = failures.length ? 1 : 0;
}
try { run(); }
catch (e) {
  console.error(e.code?.startsWith('ERR_PARSE_ARGS') ? help : e.message);
  process.exitCode = 2;
}
