// All inputs are JSON data. Never execute a tool, or evaluate its arguments.
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
function check(condition, message) {
  if (!condition) throw new TypeError(message);
}

function canonical(value, depth = 0) {
  check(depth <= 64, 'Arguments exceed 64 levels of nesting');
  if (Array.isArray(value)) return value.map(v => canonical(v, depth + 1));
  if (!object(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k], depth + 1)]));
}

function parseMessages(messages) {
  const calls = new Map();
  function add(id, name, args) {
    check(typeof id === 'string' && id.trim() && !calls.has(id), 'Missing or duplicate tool call ID');
    calls.set(id, {name, args, status: 'pending'});
  }
  function finish(id, error) {
    const call = calls.get(id);
    check(call?.status === 'pending', 'Unmatched or duplicate tool result');
    check(typeof error === 'boolean', 'Invalid is_error flag');
    call.status = error ? 'error' : 'ok';
  }
  for (const m of messages) {
    check(object(m) && typeof m.role === 'string', 'Invalid message');
    if (m.role === 'assistant' && m.tool_calls !== undefined) {
      check(Array.isArray(m.tool_calls), 'Expected an array of tool_calls');
      for (const t of m.tool_calls) {
        check(t?.type === 'function' && typeof t.function?.arguments === 'string', 'Expected function call');
        let args;
        try { args = JSON.parse(t.function.arguments); }
        catch { throw new TypeError('Invalid JSON in function arguments'); }
        add(t.id, t.function.name, args);
      }
    }
    if (m.role === 'tool') finish(m.tool_call_id, false);
    if (!Array.isArray(m.content)) continue;
    for (const part of m.content) {
      if (part?.type === 'tool_use' && m.role === 'assistant') add(part.id, part.name, part.input);
      if (part?.type === 'tool_result' && m.role === 'user') finish(part.tool_use_id, part.is_error ?? false);
    }
  }
  check(calls.size, 'No supported tool calls in messages. For an empty run use {"steps":[]}.');
  return [...calls.values()];
}

export function normalize(data) {
  const messages = Array.isArray(data) ? data : data?.messages;
  const steps = Array.isArray(messages) ? parseMessages(messages) : data?.steps;
  check(Array.isArray(steps), 'Expected an object with steps or messages');
  check(steps.length <= 1500, 'Maximum 1,500 calls per run');
  return steps.map((s, i) => {
    const where = 'Call ' + (i + 1);
    check(typeof s?.name === 'string' && /^[a-zA-Z0-9_.:/-]{1,128}$/.test(s.name), where + ' has an invalid name');
    check(object(s.args), where + ' needs an args object');
    check(['ok', 'error', 'pending'].includes(s.status), where + ' needs an ok, error or pending status');
    check(s.ms === undefined || (Number.isSafeInteger(s.ms) && s.ms >= 0 && s.ms <= 1e12), where + ' has invalid ms');
    return {name: s.name, args: canonical(s.args), status: s.status, ms: s.ms, index: i + 1};
  });
}

// Align calls by name. Prefer matching identical arguments over mismatches.
// Intern the argument strings once to keep each matrix cell constant time.
function align(a, b) {
  const keys = new Map();
  const key = step => {
    const json = JSON.stringify(step.args);
    if (!keys.has(json)) keys.set(json, keys.size);
    return keys.get(json);
  };
  const left = a.map(key), right = b.map(key);
  const n = a.length, m = b.length;
  const cost = Array.from({length: n + 1}, () => new Uint16Array(m + 1));
  const pair = (i, j) => a[i].name === b[j].name
    ? cost[i + 1][j + 1] + Number(left[i] !== right[j]) : Infinity;
  for (let i = n; i >= 0; --i) {
    for (let j = m; j >= 0; --j) {
      if (i === n) cost[i][j] = 2 * (m - j);
      else if (j === m) cost[i][j] = 2 * (n - i);
      else cost[i][j] = Math.min(pair(i,j), 2 + Math.min(cost[i+1][j], cost[i][j+1]));
    }
  }
  const rows = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && cost[i][j] === pair(i, j)) {
      const before = a[i], after = b[j];
      const changes = [];
      if (left[i] !== right[j]) changes.push('args');
      if (before.status !== after.status) changes.push('status');
      rows.push({before, after, kind: changes.length ? 'changed' : 'same', changes});
      i++; j++;
    } else if (i < n && cost[i][j] === 2 + cost[i+1][j]) {
      rows.push({before: a[i++], after: null, kind: 'removed', changes: []});
    } else {
      rows.push({before: null, after: b[j++], kind: 'added', changes: []});
    }
  }
  return rows;
}

function metrics(steps) {
  return {
    calls: steps.length,
    errors: steps.filter(s => s.status === 'error').length,
    pending: steps.filter(s => s.status === 'pending').length,
    ms: steps.every(s => s.ms !== undefined) ? steps.reduce((sum, s) => sum + s.ms, 0) : null
  };
}

export function compare(baseline, candidate) {
  const a = normalize(baseline), b = normalize(candidate);
  const rows = align(a, b);
  const changed = rows.filter(row => row.kind !== 'same');
  return {
    baseline: metrics(a), candidate: metrics(b),
    differences: changed.length,
    first: changed.length ? rows.indexOf(changed[0]) + 1 : null,
    rows
  };
}

// Explicit allowlist. Tool names, arguments, result bodies and messages stay out.
export function summary(report) {
  const {baseline, candidate, differences, first, rows} = report;
  return {
    baseline, candidate, differences, first,
    rows: rows.map(({before, after, kind, changes}) => ({
      before: before?.index ?? null, after: after?.index ?? null, kind, changes
    }))
  };
}

export function evaluate(report, limits = {}) {
  const values = {...report.candidate, differences: report.differences};
  return Object.entries(limits).flatMap(([key, max]) => {
    check(Object.hasOwn(values, key) && Number.isSafeInteger(max) && max >= 0, 'Invalid limit');
    if (values[key] === null) return [key + ' unavailable'];
    return values[key] > max ? [key + ' ' + values[key] + ' exceeds ' + max] : [];
  });
}
