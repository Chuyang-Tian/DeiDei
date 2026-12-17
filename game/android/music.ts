import {useEffect} from 'react';
let ctx:AudioContext, current='', target='', volume=0, effects=0;
let source:AudioBufferSourceNode|undefined, gain:GainNode|undefined;
const clips=new Map<string,Promise<AudioBuffer>>();
async function mix(){
 if(!ctx)return;
 const now=ctx.currentTime;
 if(current===target){
   gain?.gain.setTargetAtTime(volume,now,.055);
   return;
 }
 if(source&&gain){
   gain.gain.setTargetAtTime(0,now,.09);
   source.stop(now+.5);
   source=undefined;gain=undefined;
 }
 current=target;
 if(!current)return;
 const name=current;
 if(!clips.has(name))clips.set(name,fetch(name+'.mp3').then(r=>r.arrayBuffer()).then(b=>ctx.decodeAudioData(b)));
 try{
   const audio=await clips.get(name)!;
   if(current!==name||source)return;
   source=ctx.createBufferSource();source.buffer=audio;source.loop=true;
   gain=ctx.createGain();gain.gain.value=0;
   source.connect(gain).connect(ctx.destination);
   gain.gain.setTargetAtTime(volume,ctx.currentTime,.17);
   source.start();
 }catch(e){clips.delete(name);if(name===current)current='';console.warn('音乐载入失败',e)}
}
function tone(freq:number,delay=0){
 if(!ctx||!effects||document.hidden)return;
 const t=ctx.currentTime+delay,osc=ctx.createOscillator(),g=ctx.createGain();
 osc.frequency.value=freq;g.gain.setValueAtTime(0,t);
 g.gain.linearRampToValueAtTime(.12*effects,t+.006);
 g.gain.exponentialRampToValueAtTime(.0001,t+.19);
 osc.connect(g).connect(ctx.destination);osc.start(t);osc.stop(t+.2);
}
function unlock(){
 if(!ctx){ctx=new AudioContext();void mix()}
 if(ctx.state==='suspended')void ctx.resume();
}
export function useMusic(page:string,music:number,sfx:number,phase?:string){
 useEffect(()=>{
   const visible=()=>{if(ctx)void(document.hidden?ctx.suspend():ctx.resume())};
   const tap=(e:MouseEvent)=>{
     const b=(e.target as HTMLElement).closest('button');
     if(!b||b.disabled||b.closest('.welcome-film-controls'))return;
     if(b.matches('.touch-submit,.battle-actions .primary')){tone(294);tone(440,.065)}
     else tone(b.matches('.touch-card,.card-pick')?660:493.88);
   };
   window.addEventListener('pointerdown',unlock);
   window.addEventListener('keydown',unlock);
   document.addEventListener('click',tap,true);
   document.addEventListener('visibilitychange',visible);
   return()=>{window.removeEventListener('pointerdown',unlock);window.removeEventListener('keydown',unlock);
    document.removeEventListener('click',tap,true);document.removeEventListener('visibilitychange',visible)};
 },[]);
 useEffect(()=>{
   target=['loading','profile'].includes(page)?'':['intro','table'].includes(page)?'arena':'hall';
   volume=.55*music/100;effects=sfx/100;void mix();
 },[page,music,sfx]);
 useEffect(()=>{if(phase==='revealed'){tone(523);tone(784,.09)}},[phase]);
}
