// The renderer may submit bounded rule text, never an executable or a file path.
const fs = require('node:fs/promises');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {WorkerBridge} = require('./worker-bridge.cjs');
const {workerLaunch} = require('./worker-launch.cjs');
const opponents = [
  ['rookie','简单'], ['standard','标准'], ['pressure','困难'], ['master','大师'],
  ['equilibrium','九拍'], ['counter','读招版']
];

class Arena {
  constructor(directory, context={}) {
    this.directory = directory;
    this.file = path.join(directory, 'arena-v1.json');
    const {executable,args,env} = workerLaunch(context);
    this.bridge = new WorkerBridge(executable,args,30000,undefined,env);
    this.busy = false;
  }
  async load() {
    let board;
    try {
      board = JSON.parse(await fs.readFile(this.file,'utf8'));
    } catch (error) {
      if (error.code!=='ENOENT') throw new Error('BOARD_READ');
      board = {players:[],games:[],total:0};
    }
    // Preserve local programs, totals, and old replay IDs on upgrades.
    for (const [id,label] of opponents) {
      if (board.players.some(p=>p.id===id)) continue;
      let name=label;
      for (let n=1;board.players.some(p=>p.name===name);n++) name=label+'·内置'+n;
      board.players.push({id,name,w:0,l:0,d:0});
    }
    return board;
  }
  async run(req) {
    if (this.busy) throw new Error('ARENA_BUSY');
    this.busy = true;
    try {
      const board = await this.load();
      if (req?.op==='read') return board;
      if (req?.op==='add') {
        if (typeof req.name!=='string'||typeof req.code!=='string') throw new Error('PROGRAM_EMPTY');
        const name=req.name.trim(),code=req.code.trim();
        if (!name || [...name].length>16 || /[\p{Cc}\p{Cf}]/u.test(name)) throw new Error('BAD_NAME');
        if (board.players.some(p=>p.name===name)) throw new Error('DUPLICATE_NAME');
        if (board.players.length>=100) throw new Error('BOARD_FULL');
        if (!code.includes('->')) throw new Error('PROGRAM_EMPTY');
        await this.bridge.request('arena',{code});
        board.players.push({id:randomUUID(),name,code,w:0,l:0,d:0});
      } else if(req?.op==='duel') {
        const [a,b]=[req.left,req.right].map(id=>board.players.find(p=>p.id===id));
        if (!a || !b || a===b) throw new Error('BAD_PAIR');
        const g=await this.bridge.request('arena',{left:a.code||a.id,right:b.code||b.id,seed:req.seed});
        board.total++;
        board.games.unshift({...g,left:a.id,right:b.id,number:board.total});
        board.games.length=Math.min(board.games.length,60);
        if (g.forfeits?.length===2) {a.l++;b.l++;}
        else if (g.winner==='left') {a.w++;b.l++;}
        else if(g.winner==='right') {a.l++;b.w++;}
        else {a.d++;b.d++;}
      } else throw new Error('INVALID_REQUEST');
      await fs.mkdir(this.directory,{recursive:true});
      const tmp=this.file+'.'+randomUUID()+'.tmp';
      await fs.writeFile(tmp,JSON.stringify(board),'utf8');
      await fs.rename(tmp,this.file);
      return board;
    } finally { this.busy=false; }
  }
  close() { return this.bridge.stop(); }
}
module.exports={Arena};
