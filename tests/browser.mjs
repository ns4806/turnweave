// Optional integration test. See CONTRIBUTING.md for the browser setup.
import {chromium} from 'playwright';
import {strict as assert} from 'node:assert';
import {readFile} from 'node:fs/promises';

const browser = await chromium.launch();
try {
  for (const width of [390, 1360]) {
    const page = await browser.newPage({viewport:{width,height:900},offline:true});
    const errors = [];
    page.on('pageerror',e => errors.push(e.message));
    await page.goto(new URL('../turnweave.html',import.meta.url).href);
    const content = selector => page.locator(selector).textContent();
    assert.match(await content('#inspect'),/tests.run/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    await page.locator('#forward').click();
    assert.match(await content('#inspect'),/logs.read/);
    await page.locator('#filter').check();
    assert.equal(await page.locator('#rows button').count(),3);
    for (const [id,file] of [['base','claude'],['next','chat']]) {
      const chooser = page.waitForEvent('filechooser');
      await page.locator('#'+id).click();
      await (await chooser).setFiles('examples/'+file+'.json');
      await page.getByText(file+'.json',{exact:true}).waitFor({timeout:5000});
    }
    assert.match(await content('#note'),/1 of 1/);
    const download = page.waitForEvent('download');
    await page.locator('#save').click();
    const data = await readFile(await (await download).path(),'utf8');
    assert.equal(JSON.parse(data).differences,1);
    assert.doesNotMatch(data,/tests_run|cart/);
    assert.deepEqual(errors,[]);
    await page.close();
  }
} finally { await browser.close(); }
