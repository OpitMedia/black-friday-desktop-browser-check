import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';
import { checkRegister } from './check-register.mjs';

const origin = 'http://127.0.0.1:8766';
const server = spawn(process.execPath,['desk-sale/serve.ts','--port','8766'],{stdio:'inherit'});
let browser;
try {
  for (let i=0; i<50; i++) {
    if (await fetch(origin).then(r => r.ok).catch(() => false)) break;
    await sleep(100);
  }
  browser = await chromium.launch({headless:false});
  const shots = [];
  const failures = [];
  let context, page;
  await mkdir('desk-sale/screenshots',{recursive:true});
  await checkRegister({
    async viewport(width,height,phone) {
      await context?.close();
      context = await browser.newContext({viewport:{width,height}, isMobile:phone, hasTouch:phone, deviceScaleFactor:1, serviceWorkers:'block'});
      await context.route('**/*',route => {
        if (new URL(route.request().url()).origin === origin) return route.continue();
        failures.push('external request');
        return route.abort();
      });
      page = await context.newPage();
      page.on('pageerror',() => failures.push('page error'));
      page.on('console',m => { if (['error','assert'].includes(m.type())) failures.push('console error'); });
      page.on('requestfailed',() => failures.push('request failed'));
      page.on('response',r => { if (r.status() >= 400) failures.push('HTTP error'); });
    },
    navigate:() => page.goto(origin),
    evaluate:expr => page.evaluate(expr),
    waitFor:expr => page.waitForFunction(expr),
    async capture(name,width,height) {
      await page.evaluate(() => document.fonts.ready.then(() => true));
      const path = 'desk-sale/screenshots/'+name;
      const bytes = await page.screenshot({type:'png'});
      await writeFile(path,bytes,{flag:'wx'});
      const file = await readFile(path);
      assert(file.equals(bytes) && file.length <= 262144);
      const decoded = await page.evaluate(async encoded => {
        const response = await fetch('data:image/png;base64,'+encoded);
        const image = await createImageBitmap(await response.blob());
        const ctx = new OffscreenCanvas(image.width,image.height).getContext('2d');
        ctx.drawImage(image,0,0);
        const {data} = ctx.getImageData(0,0,image.width,image.height);
        let dark=0,light=0;
        for(let i=0;i<data.length;i+=4) {
          if(data[i]<100 && data[i+1]<100 && data[i+2]<100) dark++;
          if(data[i]>230 && data[i+1]>230 && data[i+2]>230) light++;
        }
        return [image.width,image.height,dark,light];
      },file.toString('base64'));
      assert.deepEqual(decoded.slice(0,2),[width,height]);
      assert(decoded[2]>1000 && decoded[3]>1000);
      shots.push({name,width,height,bytes:file.length,sha256:createHash('sha256').update(file).digest('hex')});
    }
  });
  assert.deepEqual(failures,[]);
  assert.equal(shots.length,3);
  execFileSync(process.execPath,['desk-sale/main.ts'],{env:{...process.env,MAKEFUN_OUTPUT_DIR:'register-output'}});
  const dossier = await readFile('register-output/dossier.json');
  assert(dossier.length <= 1572864 && JSON.parse(dossier));
  for (const {name,sha256} of shots) {
    const copy = await readFile('register-output/screenshots/'+name);
    assert.equal(createHash('sha256').update(copy).digest('hex'),sha256);
  }
  console.log(JSON.stringify({site:'Desk Register',offers:27,chromium:browser.version(),shots,dossierBytes:dossier.length}));
} finally {
  server.kill();
  await browser?.close();
}
