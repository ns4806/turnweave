import {readFileSync, writeFileSync} from 'node:fs';

const read = path => readFileSync(new URL('../'+path,import.meta.url), 'utf8');
const demo = ['baseline','candidate'].map(name => JSON.parse(read('examples/'+name+'.json')));
const script = [
  "'use strict';",
  'const demo = '+JSON.stringify(demo).replaceAll('<','\\u003c')+';',
  read('src/index.js').replace(/^export /gm, ''),
  read('web/app.js')
].join('\n');
const html = read('web/template.html')
  .replace('/* CSS */', () => read('web/style.css'))
  .replace('/* JS */', () => script);
writeFileSync(new URL('../turnweave.html',import.meta.url),html);
