const {run,openMenu,openTable}=require('./browser.cjs');
run(async make=>{
 const {page:p}=await make();
 await p.addInitScript(()=>{
  window.tracks=[];window.tones=0;
  const play=AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(...a){
    window.tracks.push([this.buffer.duration,this.context.state,this.loop]);return play.apply(this,a)
  };
  const tone=OscillatorNode.prototype.start;
  OscillatorNode.prototype.start=function(...a){window.tones++;return tone.apply(this,a)}
 });
 await openMenu(p);
 await p.waitForFunction(()=>window.tracks.length>0);
 await openTable(p);
 await p.waitForFunction(()=>window.tracks.length===2&&window.tones>0);
 console.log(await p.evaluate(()=>[window.tracks,window.tones,(document.querySelector('.touch-card')!==null)]));
}).catch(e=>{console.error(e);process.exitCode=1})
