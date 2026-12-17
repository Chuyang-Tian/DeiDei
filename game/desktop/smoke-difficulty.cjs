const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

(async()=>{
  const directory = await fs.mkdtemp(path.join(os.tmpdir(),'deidei-levels-'));
  const env = {...process.env, DEIDEI_TEST_DATA_DIR:directory};
  delete env.ELECTRON_RUN_AS_NODE;
  let app;
  try {
    app = await electron.launch({args:[__dirname],env});
    const page = await app.firstWindow();
    page.setDefaultTimeout(12000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='warning')console.log(m.text().slice(0,120))});
    const button=name=>page.getByRole('button',{name,exact:true});
    await page.evaluate(async()=>{
      await window.desktop.profile.create({nickname:'练习生',avatar_id:'leaf'});
    });
    await page.reload();
    await page.evaluate(()=>{
      window.musicTracks=[];
      const play=HTMLAudioElement.prototype.play;
      HTMLAudioElement.prototype.play=function(){
        window.musicTracks.push(this);
        return play.call(this);
      };
    });
    const playing=name=>page.waitForFunction(track=>window.musicTracks.some(a=>
      a.src.endsWith(track+'.mp3')&&!a.paused&&a.currentTime>0),name);
    await button('跳过开场').click();
    await page.locator('.welcome-title button').click();
    await playing('hall');
    await page.locator('.menu-option-primary').click();
    const selected=page.locator('.difficulty-selector [aria-pressed=true]');
    await selected.waitFor();
    assert.match(await selected.innerText(),/标准/);
    for (const name of ['简单','标准','困难']) {
      await button(name).click();
      assert.match(await selected.innerText(),new RegExp(name));
    }
    await page.locator('.prepare-back').click();
    await page.locator('.menu-option-primary').click();
    await selected.waitFor();
    assert.match(await selected.innerText(),/困难/);
    await page.waitForTimeout(900);
    if(process.env.DEIDEI_SMOKE_OUTPUT)await page.screenshot({path:path.join(process.env.DEIDEI_SMOKE_OUTPUT,'difficulty.png'),scale:'css'});
    await page.locator('.prepare-start').click();
    await page.locator('.match-intro').waitFor();
    assert.match(await page.locator('.match-intro').innerText(),/博弈对手/);
    await page.locator('.cinematic-skip').click();
    await page.waitForSelector('.battle-table[data-ready=true]');
    await playing('arena');
    assert.deepEqual(errors,[]);
    console.log('PASS difficulty selection and live worker');
  } finally {
    if(app)await app.close();
    await fs.rm(directory,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1});
