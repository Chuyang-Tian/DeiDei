import {useEffect, useRef} from 'react';

export function useSceneAudio(page:string, music:number, effects:number) {
  const track = useRef<HTMLAudioElement|null>(null);
  const scene = ['intro','table'].includes(page) ? 'arena' :
    ['menu','prepare','manual','settings','result'].includes(page) ? 'hall' : null;
  useEffect(()=>{
    if (!scene) return;
    const audio = new Audio('assets/menu/'+scene+'.mp3');
    track.current = audio;
    audio.loop = true;
    audio.volume = 0;
    const sync = ()=>{
      if (document.hidden) audio.pause();
      else void audio.play().catch(err=>{if(err.name!=='AbortError') console.warn('音乐播放失败',err)});
    };
    sync();
    document.addEventListener('visibilitychange',sync);
    return ()=>{
      document.removeEventListener('visibilitychange',sync);
      audio.pause();
      track.current = null;
    };
  },[scene]);
  useEffect(()=>{
    if(track.current) track.current.volume = music/100;
  },[scene,music]);

  const context = useRef<AudioContext|null>(null);
  useEffect(()=>{
    const click = (event:MouseEvent)=>{
      if (!effects || document.hidden || !(event.target instanceof Element)) return;
      const button = event.target.closest('button');
      if (!button || button.disabled || button.closest('.welcome-film-controls')) return;
      const ctx = context.current ??= new AudioContext();
      if(ctx.state==='suspended') void ctx.resume();
      const tone = ctx.createOscillator(), gain = ctx.createGain(), now = ctx.currentTime;
      tone.frequency.value = button.matches('.card-pick') ? 660 : 494;
      gain.gain.setValueAtTime(0,now);
      gain.gain.linearRampToValueAtTime(.0012*effects,now+.006);
      gain.gain.exponentialRampToValueAtTime(.0001,now+.16);
      tone.connect(gain).connect(ctx.destination);
      tone.start(); tone.stop(now+.17);
    };
    document.addEventListener('click',click,true);
    return ()=>document.removeEventListener('click',click,true);
  },[effects]);
  useEffect(()=>()=>{void context.current?.close();context.current=null},[]);
}
