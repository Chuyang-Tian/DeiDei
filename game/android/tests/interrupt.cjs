const {run,openMenu,openTable}=require('./browser.cjs');
run(async newPage=>{
  for(const submitting of [false,true]){
    const {page:p}=await newPage();
    await openMenu(p);
    await p.evaluate(()=>{
      const Real=window.Worker;
      window.Worker=class extends Real {
        constructor(url){super(url);window.engine=this}
      };
    });
    await openTable(p);
    if(submitting){
      await p.locator('.touch-card[data-entry=Charge]').tap();
      await p.locator('.touch-submit').tap();
      await p.waitForSelector('[data-phase=submitting]');
    }
    await p.evaluate(()=>{window.engine.terminate();window.engine.dispatchEvent(new Event('error'))});
    await p.locator('dialog[aria-label="本局已中断"] .primary').tap();
    await p.waitForSelector('[data-page=menu]');
    await openTable(p);
    await p.close();
    console.log('Engine interruption and restart passed',submitting?'submitting':'idle');
  }
}).catch(e=>{console.error(e);process.exitCode=1});
