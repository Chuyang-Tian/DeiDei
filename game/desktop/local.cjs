// Local single-player adapter. The desktop renderer, worker, profile validator and assets are unchanged.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const dir=__dirname;
const home=process.env.DEIDEI_HOME||path.join(__dirname,'../../.local-outputs');
fs.mkdirSync(home,{recursive:true});
const fromGame=x=>require(path.join(dir,x));
const {WorkerPort}=fromGame('worker-port.cjs'),{ProfileStore}=fromGame('profile.cjs');
const {resolveUiAsset}=fromGame('ui-assets.cjs'),{manual,FixturePort,scenes}=fromGame('build/fixture.cjs');
const {NetworkRoomPort}=fromGame('online/network-room-port.cjs');
const online=new NetworkRoomPort({url:null,configurationError:'ROOM_NOT_CONFIGURED'});
const test=process.argv.includes('--test');
const store=new ProfileStore(test?fs.mkdtempSync(path.join(require('os').tmpdir(),'dd-local-')):path.join(home,'local-profile'));
const arena=new (fromGame("arena.cjs").Arena)(store.directory);
const key=crypto.randomBytes(24).toString('hex');
let port=new FixturePort(),origin,last=Date.now();
const record=path.join(home,test?'sync-check.json':'public-rounds.json');
let game=null;
function publish(k,p,view){
 if(k==='port.startSolo')game={id:view.match_id,level:p.difficulty,moves:[]};
 else if(['port.startTutorial','port.leave','fixture.preview'].includes(k))game=null;
 else if(game&&k==='port.getView'&&view?.public_round?.match_id===game.id){
  const round=view.public_round;
  if(+round.turn_index!==game.moves.length+1)return;
  const pair=[round.actions[view.self_id],round.actions.bot_local];
  if(!pair.every(Boolean))return;
  game.moves.push(pair.map(a=>a.is_recovery?null:a.entry_id));
 }else return;
 try{fs.writeFileSync(record,JSON.stringify(game))}catch{}
}
async function request(k,p){
 switch(k){
 case 'arena.run':return arena.run(p);
 case 'profile.read':return store.read();
 case 'profile.create': case 'profile.update': case 'profile.recover':return store.save(k.split('.')[1],p);
 case 'settings.apply':return store.save('settings',p);
 case 'manual.read':return manual;
 case 'fixture.preview':
  if(!scenes.includes(p.scene))throw Error('INVALID_SCENE');
  await port.close?.();port=new FixturePort();return port.preview(p.scene);
 case 'port.startSolo':case 'port.startTutorial':{
  const profile=await store.read();
  if(!profile||profile.local_id!==p.profile_id)throw Error('INVALID_PROFILE');
  await port.close?.();port=new WorkerPort(profile,undefined,{isPackaged:false});
  return k==='port.startSolo'?port.startSolo(p.profile_id,p.difficulty):port.startTutorial(p.profile_id);
 }
 case 'port.submit':return port.submit(p.view_id,p.entry_id);
 case 'port.getView':return port.getView();
 case 'port.tutorialNext':return port.tutorialNext(p.view_id);
 case 'port.leave':return port.leave();
 case 'online.read':case 'online.openLobby':case 'online.leave':return online.read();
 case 'ping':return null;
 case 'app.quit':setTimeout(stop,300);return null;
 default:throw Error('UNAVAILABLE');
 }}
async function stop(){await arena.close();await port.close?.();server.close();process.exit(0)}
const bridge=`const contextBridge={exposeInMainWorld:(k,v)=>window[k]=v},ipcRenderer={on(){},removeListener(){},async invoke(k,p){
 const r=await fetch('/rpc',{method:'POST',headers:{'Content-Type':'application/json','X-Session':location.hash.slice(1)},body:JSON.stringify([k,p])});
 const data=await r.json();if(k==='app.quit'){document.body.textContent='对局已关闭，可以关掉这个标签页了。';window.close()}return data;
}};
setInterval(()=>ipcRenderer.invoke('ping').catch(()=>{}),30000);
`+fs.readFileSync(path.join(dir,'preload.cjs'),'utf8').split('\n').slice(1).join('\n');
let queue=Promise.resolve();
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Frame-Options','DENY');res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
 const fail=()=>{res.writeHead(403);res.end()};
 if('http://'+req.headers.host!==origin)return fail();
 if(req.method==='POST'&&req.url==='/rpc'){
  if(req.headers.origin!==origin||req.headers['x-session']!==key||!(Number(req.headers['content-length'])<=8192))return fail();
  last=Date.now();res.setHeader('Content-Type','application/json');
  try{let chunks=[];for await(const b of req)chunks.push(b);
   const [k,p]=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   const work=queue.then(()=>request(k,p));queue=work.catch(()=>{});
   const data=await work;publish(k,p,data);
   res.end(JSON.stringify({ok:true,data}));
  }catch(e){res.end(JSON.stringify({ok:false,error:/^(?:[A-Z_]+|LINE_[0-9]+)$/.test(e.message)?e.message:'OPERATION_FAILED'}))}
  return;
 }
 if(req.method!=='GET')return fail();
 if(req.url==='/favicon.ico'){res.writeHead(204);return res.end()}
 if(req.url==='/bridge.js'){res.setHeader('Content-Type','text/javascript');return res.end(bridge)}
 const asset=resolveUiAsset(req.url==='/'?'index.html':req.url.slice(1));
 if(!asset)return fail();
 const file=path.join(dir,'build/ui',asset.relativePath);
 res.setHeader('Content-Type',asset.contentType);
 if(asset.relativePath==='index.html')return res.end(fs.readFileSync(file,'utf8').replace("connect-src 'none'","connect-src 'self'").replace('<script src="renderer','<script src="bridge.js"></script><script src="renderer'));
 const bytes=fs.statSync(file).size;
 const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
 if(m){const start=+m[1],end=Math.min(m[2]?+m[2]:bytes-1,bytes-1);
 if(start>end){res.writeHead(416);return res.end()}
 res.writeHead(206,{'Content-Length':end-start+1,'Accept-Ranges':'bytes','Content-Range':'bytes '+start+'-'+end+'/'+bytes});
 fs.createReadStream(file,{start,end}).pipe(res)}
 else{res.setHeader('Content-Length',bytes);fs.createReadStream(file).pipe(res)}
});
server.listen(0,'127.0.0.1',()=>{
 origin='http://127.0.0.1:'+server.address().port;
 const url=origin+'/#'+key;
 if(test)console.log(url);
 else{console.log('DeiDei local game - close this window to stop.\n'+url);
 if(process.platform==='win32')require('child_process').spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true,stdio:'ignore'}).unref()}
});
setInterval(()=>{if(Date.now()-last>300000)stop()},30000).unref();
