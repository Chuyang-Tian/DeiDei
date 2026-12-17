const assert=require('node:assert/strict');
const {run}=require('./browser.cjs');

run(async newPage=>{
  const {page,errors}=await newPage();
  const result=await page.evaluate(async()=>{
    const {profile,settings}=window.desktop, tests=[];
    const user={nickname:'松子',avatar_id:'leaf'};
    const check=(pass,label)=>{if (!pass) throw new Error(label);tests.push(label)};
    const read=async()=> (await profile.read()).data;
    check(await read()===null,'empty profile');
    check((await profile.create({...user,nickname:' '})).error==='INVALID_PROFILE','invalid nickname');
    check((await profile.create({...user,avatar_id:'unknown'})).error==='INVALID_PROFILE','invalid avatar');
    const saved=(await profile.create(user)).data;
    check(saved.local_id&&(await read()).local_id===saved.local_id,'create and read');
    check((await profile.create(user)).error==='PROFILE_EXISTS','refuse duplicate create');
    check((await profile.recover({...user,confirmed:true})).error==='RECOVERY_NOT_NEEDED','do not replace a valid profile');
    check(!(await settings.apply({...user,settings:{...saved.settings,music:150}})).ok,'reject invalid settings');
    const before=localStorage.profile;
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=()=>{throw new DOMException('QuotaExceededError')};
    check((await profile.update({...user,nickname:'新昵称'})).error==='SAVE_FAILED'&&localStorage.profile===before,'failed write keeps data');
    Storage.prototype.setItem=original;
    const updated=await settings.apply({...user,settings:{...saved.settings,cardStyle:'classic',music:21}});
    check(updated.data.local_id===saved.local_id&&(await read()).settings.music===21,'save retains identity');
    for(const bad of ['[','{}','null',JSON.stringify({...saved,settings:null})]){
      localStorage.profile=bad;
      check((await profile.read()).error==='PROFILE_DAMAGED','detect malformed profile');
      check((await profile.recover({...user,confirmed:false})).error==='CONFIRM_REQUIRED'&&localStorage.profile===bad,'require deliberate recovery');
      Storage.prototype.setItem=()=>{throw new DOMException('QuotaExceededError')};
      check((await profile.recover({...user,confirmed:true})).error==='SAVE_FAILED'&&localStorage.profile===bad,'failed backup keeps original');
      Storage.prototype.setItem=original;
      const recovered=await profile.recover({...user,confirmed:true});
      check(recovered.ok&&localStorage.getItem('profile-damaged-'+recovered.data.local_id)===bad,'verbatim recovery backup');
    }
    return tests.length;
  });
  console.log(result+' profile checks passed');
  await page.reload();
  const reply=await page.evaluate(async()=>{
    const {port,profile}=desktop;
    const id=(await profile.read()).data.local_id;
    const wrong=await port.startSolo('someone-else');
    const start=await port.startSolo(id);
    if(!start.ok)throw new Error(start.error);
    const view=start.data;
    const stale=await port.submit('old-view','Charge');
    const illegal=await port.submit(view.view_id,'Bi');
    const [a,b]=await Promise.all([port.submit(view.view_id,'Charge'),port.submit(view.view_id,'Charge')]);
    const conflict=await port.submit(view.view_id,'Def');
    await port.leave();
    const closed=await port.getView();
    return [wrong.error,view.options.length,stale.error,illegal.error,a.data.phase,b.data.phase,conflict.error,closed.error];
  });
  assert.deepEqual(reply,['INVALID_PROFILE',33,'STALE_VIEW','UNAVAILABLE_MOVE','submitting','submitting','REQUEST_CONFLICT','SESSION_CLOSED']);
  console.log('Worker identity, stale, illegal, duplicate, conflict and leave passed');
  assert.deepEqual(errors,[]);
  await page.close();

  const {page:p}=await newPage();
  await p.context().route('**/game.zip',route=>route.fulfill({status:404,body:''}),{times:1});
  const retry=await p.evaluate(async()=>{
    const {port,profile}=desktop;
    const id=(await profile.create({nickname:'重试',avatar_id:'sun'})).data.local_id;
    const first=await port.startTutorial(id);
    const next=await port.startTutorial(id);
    return [first.error,next.ok,next.data?.tutorial.stage];
  });
  assert.deepEqual(retry,['ENGINE_UNAVAILABLE',true,'guided']);
  console.log('Intentional missing archive recovered on explicit retry');
}).catch(e=>{console.error(e);process.exitCode=1});
