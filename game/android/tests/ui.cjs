const assert=require('node:assert/strict');
const {run,openMenu,openTable}=require('./browser.cjs');

async function tap(page,selector) {
  const element=page.locator(selector).first();
  await element.waitFor({state:'visible'});
  await element.tap();
}
async function back(page) {
  assert.equal(await page.evaluate(()=>window.mobileBack()),true);
  await page.waitForTimeout(310);
}
async function countReads(page) {
  return page.evaluate(()=>{
    const port=window.desktop.port, read=port.getView;
    window.reads=0;
    port.getView=(...args)=>{window.reads++;return read(...args)};
  });
}
async function still(page,ms) {
  const n=await page.evaluate(()=>window.reads);
  await page.waitForTimeout(ms);
  assert.equal(await page.evaluate(()=>window.reads),n);
}

async function sizes(newPage) {
  for (const [width,height,screen] of [[640,360,640],[684,360,736],[816,400,866],[915,412,915],[1024,768,1024]]) {
    const {page,errors}=await newPage(width,height,screen);
    await openMenu(page);
    const slot=page.locator('.menu-options button').nth(1);
    assert.match(await slot.textContent(),/好友联机服务器暂未开放/);
    assert.equal(await slot.isDisabled(),true);
    assert.equal(await page.locator('.menu-preview').count(),0);
    await openTable(page);
    const metrics=await page.evaluate(()=>{
      const scale=visualViewport.scale;
      const cards=Array.from(document.querySelectorAll('.touch-card'));
      const actionable=document.querySelectorAll('.touch-card,.battle-hud button,.touch-submit');
      const clipped=[...actionable].filter(e=>{
        const r=e.getBoundingClientRect();
        return r.left<0||r.top<0||r.right>innerWidth+1||r.bottom>innerHeight+1||
          !e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      }).map(e=>e.outerHTML.slice(0,100));
      const names=cards.filter(b=>b.querySelector('strong').clientWidth>b.clientWidth+1).map(b=>b.innerText);
      const box=cards[0].getBoundingClientRect();
      return {count:cards.length,rows:new Set(cards.map(el=>Math.round(el.getBoundingClientRect().top))).size,
        card:[box.width,box.height].map(n=>Math.round(n*scale)),clipped,names};
    });
    console.log(width+'x'+height+' screen='+screen,metrics);
    assert.equal(metrics.count,33);
    assert.equal(metrics.rows,3);
    assert.deepEqual(metrics.clipped,[]);
    assert.deepEqual(metrics.names,[]);
    assert.ok(metrics.card.every(n=>n>=44));
    const active=page.locator('.touch-card:not(.locked)');
    const available=await page.evaluate(async()=>(await desktop.port.getView()).data.options.filter(o=>o.available).length);
    assert.equal(await active.count(),available);
    for(let i=0;i<available;i++) {
      await active.nth(i).tap();
      assert.equal(await active.nth(i).getAttribute('aria-pressed'),'true');
    }
    assert.deepEqual(errors,[]);
    await page.close();
  }
}

async function tutorial(newPage) {
  const {page:p,errors}=await newPage(684,360,736);
  await countReads(p);
  await tap(p,'.welcome-title button');
  await p.locator('input[aria-label=昵称]').fill('测试玩家');
  await tap(p,'.welcome-card-front button[type=submit]');
  await tap(p,'.welcome-guide');
  await p.waitForSelector('.battle-table[data-ready=true]');
  const click=sel=>tap(p,sel);
  for(const [i,id] of ['Charge','Def','Bi','Charge','Def','Bi'].entries()) {
    await p.waitForSelector('[data-phase=selecting]');
    if (i===0) {
      await click('[data-entry=Def] .card-pick');
      await click('.battle-actions .primary');
      await p.waitForSelector('.tutorial-correction');
      await still(p,800);
    }
    await click('[data-entry='+id+'] .card-pick');
    await click('.battle-actions .primary');
    await p.waitForSelector('[data-phase=revealed]');
    if (i===0) await still(p,1000);
    await click('.tutorial-coach nav .primary');
  }
  await p.waitForSelector('[data-stage=complete]');
  await click('.tutorial-coach .ui-back');
  await p.waitForSelector('[data-page=menu]');
  await click('.menu-option-minor:has-text("设置")');
  await click('.settings-layout>nav button:has-text("昵称头像")');
  await p.locator('input[aria-label=昵称]').fill('保存昵称');
  await back(p);
  await p.waitForSelector('dialog[open]');
  await back(p);
  assert.equal(await p.locator('input[aria-label=昵称]').inputValue(),'保存昵称');
  await click('.settings-save');
  await p.waitForSelector('[data-page=menu]');
  await p.reload();
  await p.waitForSelector('.welcome-title button:has-text("保存昵称")');
  await click('.welcome-title button');
  await click('.menu-option-minor:has-text("图鉴")');
  await p.waitForSelector('.archive-heading');
  await back(p);
  await p.waitForSelector('[data-page=menu]');
  assert.deepEqual(errors,[]);
  console.log('Six tutorial rounds, correction, user-driven advance, settings and Back passed');
  await p.close();
}

async function battle(newPage) {
  const {page:p,errors}=await newPage();
  const click=sel=>tap(p,sel);
  await openMenu(p);
  await countReads(p);
  await openTable(p);
  await still(p,3000);
  assert.equal(await p.evaluate(()=>window.reads),0);
  await click('[data-entry=Charge].touch-card');
  await click('[data-entry=Bi].touch-card');
  assert.match(await p.locator('dialog .cannot-play').innerText(),/DD 不足/);
  await back(p);
  assert.equal(await p.locator('.touch-card[aria-pressed=true]').getAttribute('data-entry'),'Charge');
  await click('.touch-read');
  await back(p);
  await click('.battle-situation');
  await back(p);
  await back(p);
  await p.waitForSelector('dialog.pause-dialog');
  await back(p);
  await click('.battle-freeze');
  assert.equal(await p.locator('.touch-submit').isDisabled(),true);
  await click('.battle-freeze');
  await click('[data-entry=SelfBi].touch-card');
  await click('.touch-submit');
  await p.waitForSelector('[data-phase=revealed]');
  await p.waitForSelector('[data-page=result]');
  await click('.result-actions .primary');
  await click('.cinematic-skip');
  await p.waitForSelector('.battle-table[data-ready=true]');
  await click('[data-entry=Charge].touch-card');
  await click('.touch-submit');
  await p.waitForSelector('[data-phase=revealed]');
  await p.waitForSelector('.touch-deck,[data-page=result]');
  if(await p.locator('.touch-deck').count()) {
    assert.match(await p.locator('.battle-status').innerText(),/2/);
    await back(p);
    await click('.pause-actions .danger');
    await click('dialog button.primary');
  } else await back(p);
  await p.waitForSelector('[data-page=menu]');
  await back(p);
  await p.waitForSelector('dialog[aria-label="退出游戏？"]');
  await back(p);
  assert.deepEqual(errors,[]);
  console.log('0 reads in 3s, locked feedback, modal/Back, freeze, reveal, result, rematch and exit passed');
  await p.close();
}
const tests={sizes,tutorial,battle};
run(async newPage=>{
  for (const name of process.argv.length>2?process.argv.slice(2):Object.keys(tests)) await tests[name](newPage);
}).catch(e=>{console.error(e);process.exitCode=1});
