import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { MOTION_PREVIEWS } from '../src/character-engine/AnimationController.js';

const out = '.local/teacher-poses';
await mkdir(out, {recursive:true});
const server = await createServer({cacheDir:'.local/teacher-vite-preview',server:{host:'127.0.0.1',port:0,watch:null,hmr:false}});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--enable-unsafe-swiftshader']});
  const page = await browser.newPage({viewport:{width:1160,height:760}});
  const errors = [];
  page.on('pageerror', error => {errors.push(error.message); console.error(error.message);});
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/character-playground.html');
  const ready = async () => page.waitForFunction(() => Object.keys(window.__niprasCharacter?.getControllers()?.animation.motion.clips || {}).length === 6);
  await ready();
  const stage = page.locator('.character-stage');
  const presets = page.getByLabel('Quality', {exact:true});
  for(const quality of ['low','high','balanced']){
    await presets.selectOption(quality);
    await page.waitForFunction(q=>{
      const s=window.__niprasCharacter.getSnapshot();
      return s.ready && !s.loading && s.quality===q && s.avatarId==='teacher';
    },quality);
    await ready();
  }
  for(const name of MOTION_PREVIEWS) {
    await page.locator('[data-preview="'+name+'"]').click();
    await page.waitForTimeout(name==='wave'?1250:650);
    const snapshot = await page.evaluate(()=>window.__niprasCharacter.getSnapshot());
    assert.equal(snapshot.error,null);
    for (const bone of Object.values(snapshot.bones)) assert.ok(bone.quaternion.every(Number.isFinite));
    console.log(name, snapshot.teaching.motionState);
    await stage.screenshot({path:out+'/'+name+'.png'});
  }
  assert.deepEqual(errors,[]);
} finally { await browser?.close(); await server.close(); }
