const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2,'0');
const title = s => s[0].toUpperCase() + s.slice(1);
const time = ms => ms == null ? 'N/A' : ms < 1000 ? ms + 'ms' : +(ms/1000).toFixed(3) + 's';
const tool = row => (row.after ?? row.before).name;
const state = step => !step ? '—' : step.status !== 'ok' ? title(step.status)
  : step.ms === undefined ? 'OK' : time(step.ms);
let inputs, names, report, diffs, selected, target;
const side = ['base','next'];
const plot = $('plot');
const info = $('inspect');

function reset() {
  inputs = demo.slice();
  names = ['baseline.json','candidate.json'];
  $('filter').checked = false;
  $('error').hidden = true;
  render(compare(...inputs));
}

function render(result) {
  report = result;
  diffs = report.rows.flatMap((row,i) => row.kind === 'same' ? [] : [i]);
  selected = diffs[0] ?? 0;
  $('mode').textContent = inputs.every((v,i) => v === demo[i]) ? 'Demo data'
    : inputs.some((v,i) => v === demo[i]) ? 'One demo run' : 'Local files';
  side.forEach((id,i) => $(id).querySelector('strong').textContent = names[i]);
  const a = report.baseline, b = report.candidate;
  function metric(label, value, badge, color='') {
    return `<div>${label}<p>${value}<span class="pill ${color}">${badge}</span></p></div>`;
  }
  const arrow = ' <small>→</small> ';
  const delta = n => n > 0 ? '+' + n : String(n);
  const ratio = a.ms && b.ms !== null ? +(b.ms / a.ms).toFixed(2) + '×' : '—';
  $('metrics').innerHTML = metric('Tool calls', a.calls+arrow+b.calls, delta(b.calls-a.calls))
    + metric('Total tool time',time(a.ms)+arrow+time(b.ms),ratio,b.ms > a.ms ? 'up' : '')
    + metric('Tool errors',a.errors+arrow+b.errors,delta(b.errors-a.errors),b.errors ? 'bad' : 'same')
    + metric('Differences',diffs.length,report.first ? 'First at #'+pad(report.first) : 'In sync');
  for (const id of ['prev','forward','first']) $(id).disabled = !diffs.length;
  draw();
  log();
  select(selected);
}

function draw() {
  const rows = report.rows;
  const pitch = Math.max(86, ($('scroll').clientWidth - 90) / Math.max(rows.length,1));
  const width = 90 + Math.max(rows.length,1) * pitch;
  plot.style.width = width+'px';
  const x = i => 62 + pitch * (i+.5);
  const colors = {same:'#7865db',changed:'#ec892b',added:'#13a984',removed:'#db5276'};
  let paths = '', dots = '', buttons = '';
  for (const [key,y,label] of [['before',61,'A'],['after',121,'B']]) {
    let prev = null;
    dots += `<text x="29" y="${y+5}" fill="#514970" font-family="monospace" font-weight="bold">${label}</text>`;
    rows.forEach((row,i) => {
      if (!row[key]) return;
      const color = colors[row.kind];
      const cx = x(i);
      if (prev !== null) {
        const left = x(prev), span = cx-left;
        const bend = i-prev > 1 ? (y < 90 ? -24 : 24) : 0;
        paths += `<path d="M${left} ${y} c${span*.28} ${bend} ${span*.72} ${bend} ${span} 0"
          fill="none" stroke="${bend ? '#a198ed' : '#bcb4f5'}" stroke-width="4"/>`;
      }
      prev = i;
      dots += `<circle cx="${cx}" cy="${y}" r="13" fill="${color}" opacity=".14"/>
        <circle cx="${cx}" cy="${y}" r="8" fill="${color}" stroke="white" stroke-width="2"/>`;
      if (row[key].status === 'error') dots += `<path d="M${cx-3} ${y-3}l6 6m0 -6l-6 6" stroke="white" stroke-width="2"/>`;
    });
  }
  rows.forEach((row,i) => {
    const cx = x(i);
    if (row.before && row.after) {
      paths += `<path d="M${cx} 61V121" stroke="${colors[row.kind]}" stroke-width="2" opacity=".48" stroke-dasharray="3 4"/>`;
    }
    if (row.kind !== 'same') {
      const glyph = {changed:'≠',removed:'−',added:'+'}[row.kind];
      dots += `<circle cx="${cx}" cy="91" r="10" fill="${colors[row.kind]}"/>
        <text x="${cx}" y="96" fill="white" text-anchor="middle" font-weight="bold">${glyph}</text>`;
    }
    // normalize() restricts tool names to a small set of identifier characters.
    buttons += `<button class="point" data-i="${i}" style="left:${cx}px;width:${Math.min(125,pitch-4)}px"
      aria-label="Row ${i+1}, ${tool(row)}, ${row.kind}"><span>${pad(i+1)}</span><b>${tool(row)}</b></button>`;
  });
  plot.innerHTML = `<svg aria-hidden="true">${paths}${dots}</svg>` + buttons;
  highlight();
}

function log() {
  $('rows').innerHTML = report.rows.map(({before:a,after:b,kind},i) => {
    if ($('filter').checked && kind === 'same') return '';
    return `<button class="row" data-i="${i}"><span>${pad(i+1)}</span><strong>${(a??b).name}</strong>
      <span class="${a?.status}">${state(a)}</span><span class="${b?.status}">${state(b)}</span>
      <span class="pill ${kind}">${title(kind)}</span></button>`;
  }).join('') || '<p>No calls match this view.</p>';
  highlight();
}

function highlight() {
  document.querySelectorAll('[data-i]').forEach(el => el.setAttribute('aria-pressed', String(+el.dataset.i === selected)));
}

function select(i) {
  selected = i;
  highlight();
  const row = report.rows[i];
  const pos = diffs.indexOf(i);
  $('note').textContent = pos < 0 ? diffs.length+' differences' : 'Difference '+(pos+1)+' of '+diffs.length;
  $('badge').textContent = row ? title(row.kind) : 'Empty';
  $('badge').className = row?.kind ?? 'same';
  info.replaceChildren();
  if (!row) { info.textContent = 'Both runs are empty.'; return; }
  for (const id of ['plot','rows']) {
    const item = $(id).querySelector('[aria-pressed=true]');
    if (!item) continue;
    if (id === 'plot') $('scroll').scrollLeft = item.offsetLeft - $('scroll').clientWidth/2;
    else {
      const offset = item.getBoundingClientRect().top - $('rows').getBoundingClientRect().top;
      if (offset < 0 || offset + item.offsetHeight > $('rows').clientHeight) $('rows').scrollTop += offset;
    }
  }
  const a = row.before, b = row.after;
  const keys = [...new Set([...Object.keys(a?.args ?? {}),...Object.keys(b?.args ?? {})])];
  const changed = new Set(keys.filter(k => JSON.stringify(a?.args[k]) !== JSON.stringify(b?.args[k])));
  const label = {added:'Only in the candidate.',removed:'Only in the baseline.',same:'Arguments and status match.',
    changed:[changed.size ? 'Changed inputs: '+[...changed].join(', ')+'.' : '',
      row.changes.includes('status') ? 'Status: '+a?.status+' → '+b?.status+'.' : ''].join(' ')};
  info.innerHTML = '<strong></strong><p></p><div class="args"></div>';
  info.querySelector('strong').textContent = '#'+pad(i+1)+'  '+tool(row);
  info.querySelector('p').textContent = label[row.kind];
  for (const [step,name] of [[a,'A · Baseline'],[b,'B · Candidate']]) {
    const box = document.createElement('div');
    const heading = document.createElement('b');
    heading.textContent = name;
    box.append(heading, document.createElement('br'), step ? '#'+pad(step.index)+' · '+step.status+' · '+time(step.ms) : 'Absent');
    const pre = document.createElement('pre');
    if (!step) pre.textContent = '—';
    else {
      pre.append('{');
      Object.entries(step.args).forEach(([key,v],j) => {
        pre.append(j ? ',\n  ' : '\n  ');
        const line = document.createElement(changed.has(key) ? 'mark' : 'span');
        line.textContent = JSON.stringify(key)+': '+JSON.stringify(v,null,2).replaceAll('\n','\n  ');
        pre.append(line);
      });
      pre.append(Object.keys(step.args).length ? '\n}' : '}');
    }
    box.append(pre);
    info.querySelector('.args').append(box);
  }
}

async function loadFile(file, index) {
  if (!file) return;
  try {
    if (file.size > 8*1024**2) throw Error('File exceeds 8 MiB');
    const proposal = inputs.slice();
    let data;
    const raw = await file.text();
    try { data = JSON.parse(raw); } catch { throw Error('Invalid JSON'); }
    proposal[index] = data;
    proposal[1-index] = inputs[1-index];
    const result = compare(...proposal);
    inputs = proposal;
    names[index] = file.name;
    $('error').hidden = true;
    render(result);
  } catch (err) {
    $('error').textContent = 'Could not import file. '+err.message;
    $('error').hidden = false;
  }
}

side.forEach((id,i) => {
  const el = $(id);
  el.onclick = () => { target = i; $('file').click(); };
  el.ondragover = e => { e.preventDefault(); el.classList.add('drag'); };
  el.ondragleave = () => el.classList.remove('drag');
  el.ondrop = e => { e.preventDefault(); el.classList.remove('drag'); loadFile(e.dataTransfer.files[0],i); };
});
$('file').onchange = e => { loadFile(e.target.files[0],target); e.target.value = ''; };
for (const id of ['plot','rows']) $(id).onclick = e => {
  const item = e.target.closest('[data-i]');
  if (item) select(+item.dataset.i);
};
$('filter').onchange = () => {
  log();
  if ($('filter').checked && diffs.length && !diffs.includes(selected)) select(diffs[0]);
};
$('reset').onclick = reset;
$('first').onclick = () => select(diffs[0]);
$('forward').onclick = () => select(diffs.find(i => i > selected) ?? diffs[0]);
$('prev').onclick = () => select(diffs.findLast(i => i < selected) ?? diffs.at(-1));
$('help').onclick = () => $('guide').showModal();
$('save').onclick = () => {
  const a = document.createElement('a');
  a.download = 'turnweave-summary.json';
  a.href = URL.createObjectURL(new Blob([JSON.stringify(summary(report),null,2)],{type:'application/json'}));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),2000);
};
window.addEventListener('resize', () => { draw(); select(selected); });
reset();
