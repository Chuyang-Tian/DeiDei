import React,{useEffect,useRef,useState} from 'react';
import type {Manual} from './types';

type Player = {id:string;name:string;code?:string;w:number;l:number;d:number};
type Action = {entry:string|null;actual:string|null;invalid?:boolean;dd:number};
type Game = {number:number;seed:number;left:string;right:string;winner:'left'|'right'|null;
  forfeits?:('left'|'right')[];limit:boolean;rounds:[Action,Action][]};
export type Board = {players:Player[]; games:Game[]; total:number};
export type Request = {op:'read'}|{op:'add';name:string;code:string}|{op:'duel';left:string;right:string;seed:number};

const presets=[
  ['抢攻','opp_dd=0 & can=Pragon -> Bi Pragon:3\nopp_dd=0 & can=Bi -> Bi\nopp_can=Bi & can=Reflect -> Def:2 Reflect\ncan=NieXiang -> NieXiang\ncan=Three -> Three:2 Pragon Bi\ncan=Pragon -> Pragon Bi\n* -> Charge:4 Def'],
  ['强化削','turn=1 -> JuYan\nturn=2 -> Def\nturn=3 -> Charge\nturn=4 -> Def\nboost=1 & can=Xiao -> Xiao\ncan=NieXiang -> NieXiang\ncan=Bi -> Bi\n* -> Charge Def'],
  ['读招','opp_last=Charge & can=Reflect -> Reflect:2 Def:3 Cloud\nopp_last=Def & can=Pragon & can=LiQiang -> Pragon LiQiang\nopp_can=NieXiang & can=Reflect -> Reflect NieXiangDef\ncan=Three -> Bi Three Pragon\ncan=Bi -> Bi\n* -> Charge:4 Def']
];
const errors:Record<string,string>={BAD_NAME:'请填写 1 至 16 字的名字',DUPLICATE_NAME:'名字已被使用，换个版本名试试',PROGRAM_SIZE:'程序限 32 行、1400 字节',PROGRAM_EMPTY:'请至少写一条 条件 -> 招式',BAD_PAIR:'请选两种不同的算法',BOARD_FULL:'已达到 100 支队伍上限',BOARD_READ:'无法读取本机榜单',INVALID_SEED:'种子需为非负整数',ARENA_BUSY:'对局进行中，稍后再试'};
const rate=(p:Player)=>(p.w+p.d*.5)/(p.w+p.d+p.l||1);
const count=(p:Player)=>p.w+p.d+p.l;

export function Arena({manual,onExit}:{manual:Manual;onExit:()=>void}){
 const [board,setBoard]=useState<Board>({players:[],games:[],total:0});
 const [left,setLeft]=useState('equilibrium'),[right,setRight]=useState('master');
 const [seed,setSeed]=useState('12000'),[pairs,setPairs]=useState(5);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[problem,setProblem]=useState('');
 const [draft,setDraft]=useState(''),[code,setCode]=useState(presets[0][1]);
 const [selected,setSelected]=useState(0),[panel,setPanel]=useState<'match'|'code'>('match');
 const [slot,setSlot]=useState(0);
 const [comparison,setComparison]=useState<{ids:string[];scores:{bot:string;points:number[];games:number[]}[]}|null>(null);
 const halt=useRef(false);
 const main=useRef<HTMLElement>(null);
 useEffect(()=>{main.current?.scrollTo(0,0)},[panel]);
 const names = Object.fromEntries(manual.entries.map(o=>[o.entry_id,o.name]));
 const who=(id:string)=>board.players.find(p=>p.id===id)?.name||'';
 const game=board.games.find(g=>g.number===selected)||board.games[0];
 const ranked=board.players.slice().sort((a,b)=>Number(count(b)>0)-Number(count(a)>0)||rate(b)-rate(a)||b.w-a.w);
 async function call(req:Request){
  const reply=await window.desktop.arena(req);
  if(!reply.ok) throw Error(reply.error);
  setBoard(reply.data);return reply.data;
 }
 async function execute(fn:()=>Promise<void>){
  setBusy(true);setProblem('');halt.current=false;
  try{await fn()}catch(e){
   const text=(e as Error).message;
   setProblem(text.startsWith('LINE_')?'第 '+text.slice(5)+' 行有误，请检查条件、权重或招式 ID':errors[text]||'请求失败 · '+text);
  }finally{setBusy(false)}
 }
 useEffect(()=>{void execute(async()=>{await call({op:'read'})})},[]);
 const submit=()=>execute(async()=>{
  const next=await call({op:'add',name:draft,code});
  (slot?setRight:setLeft)(next.players.at(-1)!.id);
  setComparison(null);setDraft('');setPanel('match');setMessage('算法已提交，可以开始比赛。');
 });
 const play=()=>execute(async()=>{
  setComparison(null);
  const n=Number(seed);
  if(!seed.trim()||!Number.isInteger(n)||n<0||n+pairs>2147483648)throw Error('INVALID_SEED');
  let w=0,l=0,d=0;
  for(let i=0;i<2*pairs&&!halt.current;i++){
   const flip=i%2===1;
   const next=await call({op:'duel',left:flip?right:left,right:flip?left:right,seed:n+Math.floor(i/2)});
   const g=next.games[0];setSelected(g.number);
   if(g.forfeits?.length===2)l++;else if(!g.winner)d++;else if(g[g.winner]===left)w++;else l++;
   setMessage((i+1)+' / '+(2*pairs)+' 局　'+who(left)+'　'+w+' 胜 '+d+' 平 '+l+' 负');
  }
 });
 const compare=()=>execute(async()=>{
  const n=Number(seed);
  if(!seed.trim()||!Number.isInteger(n)||n<0||n+pairs>2147483648)throw Error('INVALID_SEED');
  const ids=[left,right];
  const scores=board.players.filter(p=>!p.code&&!ids.includes(p.id)).map(p=>({bot:p.id,points:[0,0],games:[0,0]}));
  const size=scores.length*4*pairs;
  let done=0;
  setComparison({ids,scores});
  for(const row of scores)for(let i=0;i<pairs;i++)for(let seat=0;seat<2;seat++)for(let j=0;j<2;j++){
   if(halt.current){setMessage('测评已停止，保留已完成的对局。');return}
   const [a,b]=seat?[row.bot,ids[j]]:[ids[j],row.bot];
   const next=await call({op:'duel',left:a,right:b,seed:n+i});
   const g=next.games[0];setSelected(g.number);
   row.games[j]++;
   row.points[j]+=g.forfeits?.length===2 ? 0 : g.winner===null ? 0.5 : Number(g[g.winner]===ids[j]);
   setComparison({ids,scores:scores.map(r=>({...r,points:[...r.points],games:[...r.games]}))});
   setMessage('同组测评　'+(++done)+' / '+size+' 局');
  }
 });
 function editor(i:number){
  setSlot(i);setPanel('code');setProblem('');
  const current=board.players.find(p=>p.id===(i?right:left));
  setCode(current?.code||presets[i][1]);setDraft('');
 }
 function entry(a:Action){
  if(a.invalid)return (a.entry?names[a.entry]:'未出招')+' · 判负';
  if(!a.entry)return '自动休整';
  return names[a.entry]+(a.actual&&a.actual!==a.entry?' · '+names[a.actual]:'');
 }
 function outcome(g:Game){
  if(g.forfeits?.length===2)return '双方违规，各判负';
  if(g.forfeits?.length)return who(g[g.forfeits[0]])+' 违规判负';
  return g.winner?who(g[g.winner])+' 获胜':g.limit?'达到拍数上限':'双方同时淘汰';
 }
 return <main ref={main} className="competition">
  <header><div><small>DEIDEI　/　LOCAL LEAGUE</small><h1>算法竞技场</h1></div>
   <div className="league-meta">经典规则 1.0.1　 ·　{board.players.length} 支队伍　 ·　{board.total} 局</div>
   <button aria-label="返回主菜单" disabled={busy} onClick={onExit}>← 返回主菜单</button></header>
  <div className="league-grid">
   <div className="league-column">
    <section><div className="league-title"><h2>双人挑战</h2><small>01　/　MATCH</small></div>
     <div className="league-seats">{[left,right].map((id,i)=><div key={i}>
      <label>{i?'乙方':'甲方'}算法<select aria-label={i?'乙方算法':'甲方算法'} disabled={busy} value={id} onChange={e=>{(i?setRight:setLeft)(e.target.value);setMessage('');setComparison(null)}}>
       {board.players.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <button disabled={busy} onClick={()=>editor(i)}>＋ 提交{i?'乙':'甲'}方算法</button></div>)}</div>
     <div className="league-controls">
      <label>起始种子<input disabled={busy} value={seed} onChange={e=>setSeed(e.target.value)} type="number" min="0"/></label>
      <label>对战局数<select disabled={busy} value={pairs} onChange={e=>setPairs(Number(e.target.value))}>
       {[1,5,10,25,50].map(p=><option key={p} value={p}>{p*2} 局</option>)}</select></label>
      {busy?<button onClick={()=>{halt.current=true}}>本局后停止</button>:<button className="launch" disabled={left===right||!board.players.length} onClick={play}>开始对战</button>}
     </div>
     {!busy&&<button className="league-compare" disabled={left===right||!board.players.length} onClick={compare}>同组测评 · 各打其余内置对手，共 {board.players.filter(p=>!p.code&&![left,right].includes(p.id)).length*pairs*4} 局</button>}
     {comparison&&<table className="group-scores"><thead><tr><th>对手</th>{comparison.ids.map(id=><th key={id}>{who(id)} 得分</th>)}</tr></thead>
      <tbody>{[...comparison.scores,{bot:'total',points:[0,1].map(j=>comparison.scores.reduce((n,r)=>n+r.points[j],0)),games:[0,1].map(j=>comparison.scores.reduce((n,r)=>n+r.games[j],0))}].map(r=>
       <tr key={r.bot}><td>{r.bot==='total'?'合计':who(r.bot)}</td>{r.points.map((v,j)=><td key={j}>{r.games[j]?v+' / '+r.games[j]:'—'}</td>)}</tr>)}</tbody></table>}
     <p aria-live="polite">{left===right?'请选择两种不同的算法':message||'非法出招直接判负。每个种子换边两局，40 拍未决记平。'}</p>
     {problem&&<p role="alert">{problem}</p>}
    </section>
    <section className="ranking"><div className="league-title"><h2>本机积分榜</h2><small>02　/　STANDINGS</small></div>
     <table><thead><tr>{['排名','算法','胜','平','负','得分率'].map(t=><th key={t}>{t}</th>)}</tr></thead>
      <tbody>{ranked.map((p,i)=><tr key={p.id}><td>{count(p)?i+1:'—'}</td><td>{p.name}</td><td>{p.w}</td><td>{p.d}</td><td>{p.l}</td><td>{count(p)?(rate(p)*100).toFixed(1)+'%':'待赛'}</td></tr>)}</tbody>
     </table><p>胜 1 分，平 0.5 分。按场均得分排序，含重复对战，未校正对手强度。</p>
    </section>
   </div>
   {panel==='code'?<section className="league-editor">
    <div className="league-title"><h2>提交{slot?'乙':'甲'}方算法</h2><button disabled={busy} onClick={()=>{setPanel('match');setProblem('')}}>返回战报</button></div>
    <div className="league-controls"><label>算法名或版本<input placeholder="例如　反击 v1" maxLength={16} value={draft} onChange={e=>setDraft(e.target.value)}/></label>
     <button className="launch" disabled={busy} onClick={submit}>校验并提交</button></div>
    <div className="league-presets">填入示例 {presets.map(([name,src])=><button key={name} onClick={()=>setCode(src)}>{name}</button>)}</div>
    <textarea aria-label="算法规则" spellCheck={false} value={code} onChange={e=>setCode(e.target.value)}/>
    {problem&&<p role="alert">{problem}</p>}
    <p>每行写「条件 -&gt; 招式:权重 招式」。首条条件满足的规则按原权重抽一次，权重默认为 1，范围 1–99。抽到非法招式或没出招直接判负。请用 can 检查资格，末行可写 * -&gt; Def。最多 32 行、1400 字节。</p>
    <p>* 表示始终成立，&amp; 连接多个条件，# 后为注释。支持 =、!=、&gt;、&lt;、&gt;=、&lt;=。turn 从 1 起。dd 为资源，nx 为聂湘充能，light 为雷电，bombs 为成熟炸药。boost、liq、copy、cloud 分别指强化削、历强、可复制、首次云资格，用 1 或 0 表示。</p>
    <p>last=Def 表示上一拍出了普通防御，首拍和自动休整记 none。can=Bi 表示当前能出 bi。加 opp_ 查询对手，例如 opp_can=Bi &amp; opp_dd&gt;=1。</p>
    <details><summary>查看全部 33 招及对应 ID</summary>{manual.entries.map(m=><p key={m.entry_id}>{m.name}　<code>{m.entry_id}</code></p>)}</details>
   </section>:<section className="league-replay">
    <div className="league-title"><h2>逐拍战报</h2><small>03　/　REPLAY</small></div>
    {!game?<div className="league-empty"><strong>VS</strong><h3>{who(left)}　对　{who(right)}</h3><p>对战后可在这里查看每一拍的出招和剩余 DD。</p></div>:<>
     <select aria-label="历史对局" value={game.number} onChange={e=>setSelected(Number(e.target.value))}>{board.games.map(g=><option key={g.number} value={g.number}>#{g.number}　{who(g.left)} / {who(g.right)}　·　{outcome(g)}</option>)}</select>
     <div className="league-outcome"><strong>{outcome(game)}</strong>
      <small>种子 {game.seed}　 /　 {game.rounds.length} 拍</small></div>
     <table><thead><tr><th>拍</th><th>{who(game.left)}</th><th>DD</th><th>{who(game.right)}</th><th>DD</th></tr></thead>
      <tbody>{game.rounds.map((turn,i)=><tr key={i}><td>{i+1}</td>{turn.map((a,j)=><React.Fragment key={j}><td>{entry(a)}</td><td>{+(a.dd/6).toFixed(2)}</td></React.Fragment>)}</tr>)}</tbody></table>
     <p>保留最近 60 局。违规拍不结算，显示拍前 DD。双方违规各记一负，均得 0 分。</p>
     <button disabled={busy} onClick={()=>{setComparison(null);setLeft(game.left);setRight(game.right);setSeed(String(game.seed));setPairs(1);setMessage('已载入比赛设置，开始对战可重赛。')}}>载入本局设置</button>
    </>}
   </section>}
  </div>
 </main>
}
