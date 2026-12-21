// Lightweight event-handler checks for environments without a browser.
// The separate Playwright smoke test exercises the actual rendered HTML.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

function viewer() {
  const elements = new Map();
  function element(key) {
    if (!elements.has(key)) elements.set(key, {
      style: {}, clientWidth: 1120, checked: false,
      append() {}, replaceChildren() {}, querySelector: name => element(key + name),
      getBoundingClientRect: () => ({top:0})
    });
    return elements.get(key);
  }
  const document = {
    getElementById: element, querySelectorAll: () => [], createElement: () => element(Symbol())
  };
  const html = readFileSync(new URL('../turnweave.html',import.meta.url),'utf8');
  const script = html.split('<script>')[1].split('</script>')[0];
  runInNewContext(script,{document,window:{addEventListener() {}}});
  return element;
}

test('packaged viewer starts, navigates and filters the demo', () => {
  const el = viewer();
  assert.match(el('metrics').innerHTML,/14.8s/);
  assert.equal(el('inspectstrong').textContent,'#05  tests.run');
  el('forward').onclick();
  assert.equal(el('inspectstrong').textContent,'#06  logs.read');
  el('prev').onclick();
  assert.equal(el('note').textContent,'Difference 1 of 3');
  el('filter').checked = true;
  el('filter').onchange();
  assert.doesNotMatch(el('rows').innerHTML,/git.status/);
});
test('import retains the working comparison after malformed input', async () => {
  const el = viewer();
  const upload = async (id,raw) => {
    el('file').click = () => {};
    el(id).onclick();
    el('file').onchange({target:{files:[{name:'local.json',text:async () => raw}]}});
    await new Promise(resolve => setImmediate(resolve));
  };
  await upload('base','{"steps":[]}');
  await upload('next','{"steps":[]}');
  assert.equal(el('badge').textContent,'Empty');
  assert.equal(el('mode').textContent,'Local files');
  await upload('next','oops');
  assert.equal(el('error').hidden,false);
  assert.equal(el('badge').textContent,'Empty');
  el('reset').onclick();
  assert.equal(el('mode').textContent,'Demo data');
});
