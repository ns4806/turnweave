import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {compare, normalize, summary, evaluate} from '../src/index.js';

const example = name => JSON.parse(readFileSync(new URL('../examples/'+name+'.json', import.meta.url)));
const step = (name, args = {}) => ({name, args, status: 'ok'});
const trace = (...steps) => ({steps});
const pair = (...args) => compare(...args.map(n => example(n)));
const kinds = (a,b) => compare(a,b).rows.map(r => r.kind);
const x = step('lookup'), y = step('check'), z = step('send');
const empty = trace();

test('synthetic demo finds the suite change and two extra calls', () => {
  const r = pair('baseline','candidate');
  assert.equal(r.first,5);
  assert.equal(r.differences,3);
  assert.equal(r.candidate.ms,14800);
  assert.equal(r.baseline.ms,5000);
  assert.deepEqual(r.rows[4].changes,['args','status']);
  assert.equal(r.rows[7].before.index,6);
});
test('empty and identical runs have no divergence', () => {
  assert.equal(compare(empty,empty).first,null);
  assert.equal(pair('baseline','baseline').differences,0);
});
test('structural comparison handles nested object key order', () => {
  const a = step('test',{u:[{b:1,a:null}]});
  const b = step('test',{u:[{a:null,b:1}]});
  assert.deepEqual(kinds(trace(a),trace(b)),['same']);
});
test('array order is significant', () => {
  const seq = ids => trace(step('list',{ids}));
  assert.deepEqual(kinds(seq([1,2]),seq([2,1])),['changed']);
});
test('repeated tools choose the matching arguments', () => {
  const q = step('lookup',{search:'a'});
  assert.deepEqual(kinds(trace(x,y),trace(q,x,y)),['added','same','same']);
});
test('replacement is a removal and an addition', () => {
  assert.deepEqual(kinds(trace(x,y,z),trace(x,z,z)),['same','removed','same','added']);
});
test('terminal insertions and removals', () => {
  assert.deepEqual(kinds(empty,trace(x,y)),['added','added']);
  assert.deepEqual(kinds(trace(x),empty),['removed']);
});
test('duration changes do not change behavior', () => {
  const r = compare(trace({...x,ms:0}),trace({...x,ms:10}));
  assert.equal(r.first,null);
  assert.deepEqual(evaluate(r,{ms:9}),['ms 10 exceeds 9']);
});
test('parallel results are paired by ID across providers', () => {
  const r = pair('claude','chat');
  assert.deepEqual(r.rows.map(v => v.changes),[['status'],[]]);
  assert.equal(r.baseline.errors,1);
});
test('unanswered calls stay pending', () => {
  const c = example('claude');
  c.messages.pop();
  const r = compare(empty,c);
  assert.equal(r.candidate.pending,2);
  assert.equal(evaluate(r,{pending:0}).length,1);
});
test('orphan results and duplicate IDs fail closed', () => {
  const c = example('chat');
  assert.throws(() => normalize(c.slice(1)),/Unmatched/);
  assert.throws(() => normalize([...c,c[0]]),/duplicate/);
  assert.throws(() => normalize([...c,c[1]]),/duplicate/);
});
test('malformed function arguments do not leak into errors', () => {
  const c = example('chat');
  c[0].tool_calls[0].function.arguments = 'private content';
  assert.throws(() => normalize(c),{message:'Invalid JSON in function arguments'});
});
test('unknown formats and empty message arrays fail explicitly', () => {
  for (const bad of [null,{},[],{messages:[{role:'user',content:'hello'}]}]) assert.throws(() => normalize(bad));
});
test('invalid input fields and nesting are rejected', () => {
  for (const bad of [{ms:-1},{ms:1.5},{status:'unknown'},{args:null},{name:'<script>'},{name:''}]) {
    assert.throws(() => normalize(trace({...x,...bad})));
  }
  const deep = Array.from({length:70}).reduce(v => ({v}),{});
  assert.throws(() => normalize(trace(step('read',deep))),/nesting/);
});
test('own __proto__ keys remain plain data', () => {
  const args = JSON.parse('{"__proto__":{"value":123}}');
  assert.deepEqual(kinds(trace(step('lookup',args)),trace(x)),['changed']);
  assert.equal({}.value,undefined);
});
test('summary suppresses names and arguments', () => {
  const data = summary(compare(empty,trace(step('private',{secret:'hidden'}))));
  assert.doesNotMatch(JSON.stringify(data),/private|secret|hidden/);
  assert.equal(data.rows[0].after,1);
});
test('limits are inclusive and missing duration fails a timing gate', () => {
  const r = pair('baseline','candidate');
  assert.deepEqual(evaluate(r,{calls:10,ms:14800,differences:3,errors:1}),[]);
  assert.equal(evaluate(r,{calls:9,errors:0,ms:5000}).length,3);
  assert.deepEqual(evaluate(pair('chat','claude'),{ms:5}),['ms unavailable']);
  assert.throws(() => evaluate(r,{error:1}));
  assert.throws(() => evaluate(r,{ms:-1}));
});
test('1500 calls compare successfully, larger runs are rejected', () => {
  const run = trace(...Array(1500).fill(x));
  assert.equal(compare(run,run).differences,0);
  run.steps.push(y);
  assert.throws(() => normalize(run),/1,500/);
});
test('alignment reconstructs both originals for all small sequences', () => {
  const seq = [[]];
  for (let n = 1; n <= 4; n++) {
    for (const a of seq.filter(v => v.length === n-1)) for (const t of [x,y]) seq.push([...a,t]);
  }
  for (const a of seq) for (const b of seq) {
    const {rows} = compare(trace(...a),trace(...b));
    assert.deepEqual(rows.map(r => r.before).filter(Boolean),normalize(trace(...a)));
    assert.deepEqual(rows.map(r => r.after).filter(Boolean),normalize(trace(...b)));
  }
});
const cli = (...args) => spawnSync(process.execPath,['src/cli.js',...args],{
  cwd:new URL('..',import.meta.url),encoding:'utf8'
});
const files = ['examples/baseline.json','examples/candidate.json'];
test('CLI success and help', () => {
  assert.equal(cli(...files).status,0);
  assert.match(cli('--help').stdout,/Usage/);
});
test('CLI emits machine-readable failures and returns 1', () => {
  const r = cli(...files,'--json','--max-errors','0');
  assert.equal(r.status,1);
  assert.deepEqual(JSON.parse(r.stdout).failures,['errors 1 exceeds 0']);
  assert.doesNotMatch(r.stdout,/cart|tests.run/);
});
test('CLI distinguishes usage and file errors from regressions', () => {
  for (const args of [[],['no-file',files[1]],['src/index.js',files[0]],[...files,'--max-ms','foo'],[...files,'--bad']]) {
    assert.equal(cli(...args).status,2);
  }
});
