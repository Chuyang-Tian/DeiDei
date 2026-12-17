const {createServer}=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require(path.resolve(process.env.GAME||'..','desktop/node_modules/playwright-core'));
const root=path.resolve(process.env.WEB||'web');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.webp':'image/webp','.png':'image/png','.wasm':'application/wasm','.json':'application/json','.mp4':'video/mp4'};

async function run(test) {
  const server=createServer((req,res)=>{
    const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
    if (!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){
      res.writeHead(404);res.end();return;
    }
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser=await chromium.launch({channel:'chrome'});
    const url='http://127.0.0.1:'+server.address().port+'/index.html';
    const newPage=async(width=816,height=400,screenWidth=866,motion='reduce')=>{
      const page=await browser.newPage({viewport:{width,height},screen:{width:screenWidth,height},isMobile:true,hasTouch:true,reducedMotion:motion,locale:'zh-CN'});
      page.setDefaultTimeout(12000);
      const errors=[];
      page.on('pageerror',e=>{errors.push(e.message);console.error('pageerror',e.message)});
      page.on('console',e=>{if(e.type()==='error'&&!e.text().includes('404'))console.error(e.text().slice(0,220))});
      await page.goto(url);
      await page.waitForSelector('.welcome-scene');
      return {page,errors};
    };
    await test(newPage);
  } finally {
    if (browser) await browser.close();
    server.closeAllConnections();server.close();
  }
}
async function openMenu(p) {
  await p.evaluate(async()=>{if(!(await window.desktop.profile.read()).data)await window.desktop.profile.create({nickname:'试牌',avatar_id:'leaf'})});
  await p.reload();
  await p.locator('.welcome-title button').tap();
  await p.waitForSelector('[data-page=menu]');
}
async function openTable(p) {
  await p.locator('.menu-option-primary').tap();
  await p.locator('.prepare-start').tap();
  await p.locator('.cinematic-skip').tap();
  await p.waitForSelector('.battle-table[data-ready=true]');
}
module.exports={run,openMenu,openTable};
