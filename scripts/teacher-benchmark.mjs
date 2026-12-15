// Browser measurements against the original teacher engine, at the same camera and viewport.
// Run from project root. Requires local git history and Playwright Chromium or CHROME_PATH.
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import assert from 'node:assert/strict';

const out = resolve('docs/teacher-comparison');
await mkdir(out, { recursive: true });
const base = 'db4e222ac9c721da0bf07e95c3691339596feb3c';
const old = new Map();
const files = execFileSync('git', ['ls-tree','-r','--name-only',base,'src/character-engine'], { encoding:'utf8' });
for (const path of files.split(/\r?\n/).filter(path => /\.jsx?$/.test(path))) {
  old.set(resolve(path.replace('character-engine','baseline-engine')).replaceAll('\\','/'),
    execFileSync('git', ['show', base + ':' + path], {encoding:'utf8'}));
}
const entry = resolve('src/teacher-measure.jsx').replaceAll('\\','/');
const host = await createServer({
  configFile:false, cacheDir:'.local/teacher-vite-benchmark', server:{host:'127.0.0.1',port:0,watch:null, hmr:false},
  optimizeDeps:{include:['react','react-dom/client','three','three/addons/loaders/GLTFLoader.js','three/addons/libs/meshopt_decoder.module.js']},
  plugins:[{ name:'teacher-comparison', enforce:'pre',
    resolveId(id, importer) {
      if (id === '/src/teacher-measure.jsx') return entry;
      if (id.startsWith('.') && importer) {
        const path = resolve(importer, '..', id).replaceAll('\\','/');
        if (old.has(path)) return path;
      }
    },
    load(id) {
      if (old.has(id)) return old.get(id);
      if (id !== entry) return;
      return `
        import React from 'react';
        import { createRoot } from 'react-dom/client';
        import Before from './baseline-engine/CharacterViewport.jsx';
        import After from './character-engine/CharacterViewport.jsx';
        import { MOTION_PREVIEWS } from './character-engine/AnimationController.js';
        window.names = MOTION_PREVIEWS;
        const root = createRoot(document.getElementById('mount'));
        window.mount = (mode, quality, framing) => {
          const View = mode === 'before' ? Before : After;
          window.frames = 0;
          window.start = performance.now();
          root.render(<View
            baselineLight={mode === 'matched'} outline={false} framing={framing}
            preferences={{quality,autoQuality:false,naturalIdle:false,intensity:1}}
            onReady={api => window.api = api} onError={error => window.problem = error.message}
            onFrame={()=>{ if (!window.frames++) window.loadMs=performance.now()-window.start; }}
            onAfterFrame={({rig})=>{
              if (!window.pose) return;
              for (const bone of rig.restPose.keys()) {
                if (window.pose[bone.name]) bone.quaternion.fromArray(window.pose[bone.name]);
              }
              rig.root.updateMatrixWorld(true);
            }} />);
        };
      `;
    },
    configureServer(server) {
      server.middlewares.use('/view', (_,res) => {
        res.setHeader('Content-Type','text/html');
        res.end('<link rel="icon" href="data:,"><body style="margin:0;background:#e5ebe9"><div id="mount" style="height:100vh"></div><script type="module" src="/src/teacher-measure.jsx"></script></body>');
      });
    },
  }], esbuild:{jsx:'automatic'},
});
let browser;
try {
  await host.listen();
  const url = 'http://127.0.0.1:' + host.httpServer.address().port + '/view';
  browser = await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--enable-unsafe-swiftshader']});
  const metrics = [];
  let pose;
  for (const [mode,quality] of [['before','balanced'], ['matched','high'], ['low','low'], ['balanced','balanced'], ['high','high']]) {
    const page = await browser.newPage({ viewport:{width:480,height:540}, deviceScaleFactor:1 });
    page.on('pageerror', e => console.error(e.message));
    page.on('console', msg => { if(msg.type()==='error') console.error(msg.text().slice(0,300)); });
    await page.goto(url);
    await page.waitForFunction(() => window.mount, null, {timeout:12000});
    await page.evaluate(([mode,quality]) => window.mount(mode, quality, 'portrait'),[mode,quality]);
    await page.waitForFunction(() => window.frames >= 6 || window.problem, null, {timeout:20000});
    const record = await page.evaluate(async () => {
      if (window.problem) throw Error(window.problem);
      const start = performance.now(), first = window.frames;
      await new Promise(done => setTimeout(done,3000));
      const seconds = (performance.now()-start)/1000;
      const fps = (window.frames-first)/seconds;
      const {renderer,avatarId,dpr} = window.api.getSnapshot();
      const motion = window.api.getControllers().animation.motion;
      if (motion && Object.keys(motion.clips).length !== 6) throw Error('Motion library did not load');
      const gl = document.querySelector('canvas').getContext('webgl2');
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return {avatarId, fps:+fps.toFixed(1), loadMs:Math.round(window.loadMs),
        jsHeapMiB:+(performance.memory.usedJSHeapSize/1048576).toFixed(1),dpr:dpr??1,...renderer,
        device:ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)};
    });
    assert.equal(record.avatarId,'teacher');
    console.log(mode,record.fps,record.loadMs,record.avatarId);
    metrics.push({mode,...record});
    if (!pose) pose = await page.evaluate(() => Object.fromEntries([...window.api.getControllers().rig.restPose.keys()].map(b => [b.name,b.quaternion.toArray()])));
    await page.evaluate(pose => { window.pose=pose; },pose);
    await page.waitForTimeout(400);
    await page.screenshot({path:resolve(out,mode+'.png')});
    await page.close();
  }
  await writeFile(resolve(out,'metrics.json'),JSON.stringify({base,browser:browser.version(),metrics},null,2)+'\n');
} finally { await browser?.close(); await host.close(); }
