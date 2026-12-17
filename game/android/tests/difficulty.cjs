const assert=require('node:assert/strict');
const {run,openMenu}=require('./browser.cjs');
run(async make=>{
 for(const [i,w,h] of [[0,640,360],[1,816,400],[2,1024,768]]){
  const {page:p,errors}=await make(w,h,w);
  const prepare=async()=>{await openMenu(p);await p.locator('.menu-option-primary').tap();await p.waitForSelector('.solo-levels')};
  await prepare();
  const buttons=p.locator('.solo-levels button');
  assert.equal(await buttons.nth(1).getAttribute('aria-pressed'),'true');
  for(const j of [2,0,1,i])await buttons.nth(j).tap();
  await prepare();
  assert.equal(await buttons.nth(i).getAttribute('aria-pressed'),'true');
  if(i===0)await p.screenshot({path:'../qa/prepare06.png'});
  await p.locator('.prepare-start').tap();
  await p.waitForSelector('.cinematic-skip');
  const intro=await p.locator('.match-intro').innerText();
  assert.ok(intro.includes(['入门陪练','策略对手','博弈对手'][i]),intro);
  if(i===2){
   await p.locator('.cinematic-skip').tap();
   await p.waitForSelector('.battle-table[data-ready=true]');
   await p.locator('[data-entry=SelfBi].touch-card').tap();
   await p.locator('.touch-submit').tap();
   await p.locator('.result-actions .primary').tap();
   await p.waitForSelector('.cinematic-skip');
   assert.match(await p.locator('.match-intro').innerText(),/博弈对手/);
  }
  assert.deepEqual(errors,[]);
  console.log(i,intro.slice(0,80));await p.close();
 }
});
