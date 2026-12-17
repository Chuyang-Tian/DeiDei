"""One-turn simultaneous search. No live choice tokens or pending inputs."""
from collections import Counter
from standard import StandardGame
from deidei_core.api import list_options, resolve_round
from deidei_core.entries import ENTRY_MAP
from deidei_runtime.opponent import needs_token
from deidei_runtime.solo import SoloGame

BOT = 'bot_local'
PRIOR = {
    'Charge': 16, 'Def': 9, 'Absorb': 10, 'Cloud': 7, 'LiQiang': 5,
    'Bi': 12, 'Xiao': 6, 'Pragon': 15, 'Three': 16, 'BigBi': 12,
    'Reflect': 10, 'NieXiang': 22, 'FreeThree': 18, 'ZhangXinWei': 18,
    'BombPragon': 15, 'BombVolvo': 18, 'ZengRewardBigBi': 16,
    'Shell': 24, 'Volvo': 16, 'RotateThree': 19, 'FlipVolvo': 20,
    'BombFlipVolvo': 20, 'FreeRotateThree': 20, 'JuYan': 4, 'Bomb': 4,
    'SelfBi': 2, 'ZengYi': 2, 'TianLiJun': 2,
}

def repeats(player, entry):
    if not entry:
        return False
    move = ENTRY_MAP[entry][0]
    if move == '$latest_copyable':
        move = player['latest_copyable_move']
    return bool(move and move == player['last_actual_move'])

def value(p):
    dd = int(p['dd6'])/6
    return (.08*(not p["liq_used"]) + min(dd,5)*.085 + .035*min(dd,1) + .055*min(4,int(p['nx_charge']))
            + .055*min(3,int(p['lightning'])) + .11*bool(int(p['mature_bombs']))
            + .05*bool(p['pending_bombs']) + .05*p['enhanced_xiao']
            + .10*bool(p['latest_copyable_move'] and not p['zhang_used'])
            + .15*(p['zeng_state']=='ready'))

def payoff(state, human, mine, other):
    moves = {pid:m for pid,m in ((BOT,mine),(human,other)) if m}
    # Tied branches are evaluated independently of the actual match RNG.
    branches = [pid for pid,m in moves.items() if needs_token(m,state['players'][pid])]
    score = 0
    for mask in range(1<<len(branches)):
        tokens = {pid:(mask>>i)&1 for i,pid in enumerate(branches)}
        r = resolve_round(state,moves,tokens)
        if not r['ok']:
            raise ValueError(r['error']['code'])
        nxt = r['next_state']
        if nxt['status']=='finished':
            score += {BOT:1,human:-1.18,None:0}[nxt['winner_id']]
        else:
            players = nxt['players']
            score += max(-.5,min(.5,value(players[BOT])-value(players[human])))
    return score/(1<<len(branches))

def pick(state, human, history, rng):
    def legal(pid):
        return [o['entry_id'] for o in list_options(state,pid) if o['available']]
    mine, theirs = legal(BOT), legal(human)
    if not mine:
        return None
    counts = Counter(history)
    last = state['players'][BOT]['last_actual_move']
    me, rival = state['players'][BOT], state['players'][human]
    repeat_options = [m for m in theirs if repeats(rival,m)]
    can_punish = 'LiQiang' in theirs and any(repeats(me,m) for m in mine)
    # A missed LiQiang consumes the only use, even at zero DD.
    if not repeat_options and len(mine)>1 and 'LiQiang' in mine:
        mine.remove('LiQiang')
    def likelihood(m):
        w = PRIOR.get(m,1)
        if m=='LiQiang':
            w = 19 if can_punish else 1
        if m in repeat_options:
            w += 5 + 3*counts[m]
        if m=='SelfBi' and last in ('Cloud','Absorb','Reflect'): w+=5
        return w+6*counts[m]
    opponents = sorted(theirs,key=likelihood,reverse=True)[:7] or [None]
    # Preserve key counters even if their prior is low.
    candidates = sorted(mine,key=lambda m:PRIOR.get(m,1),reverse=True)[:6]
    for m in ('Def','LiQiang','Absorb','Charge','Reflect','NieXiangDef','SelfBi'):
        if m in mine and m not in candidates and (m!='NieXiangDef' or 'NieXiang' in theirs):
            candidates.append(m)
    for threat,counter in [('Three','ThreeDef'),('Pragon','PragonDef'),('Volvo','VolvoDef')]:
        if threat in opponents and counter in mine and counter not in candidates:
            candidates.append(counter)
    if repeat_options and 'LiQiang' in mine:
        likely_repeat = max(repeat_options,key=likelihood)
        if likely_repeat not in opponents:
            opponents.append(likely_repeat)
    if can_punish and 'LiQiang' not in opponents:
        opponents.append('LiQiang')
    if len(theirs)>len(opponents):
        opponents.append(rng.choice([m for m in theirs if m not in opponents]))
    probs = [likelihood(m) for m in opponents]
    scale = sum(probs)
    prior = [p/scale for p in probs]
    matrix = [[payoff(state,human,m,o) for o in opponents] for m in candidates]
    # Blend predicted play with best replies to our evolving mixed strategy.
    visits = [0]*len(candidates)
    exposure = [0.0]*len(opponents)
    expected = [sum(x*y for x,y in zip(row,prior)) for row in matrix]
    for i in range(24):
        worst = min(range(len(opponents)),key=exposure.__getitem__)
        if not i:
            scores=expected
        else:
            scores=[.70*e+.30*row[worst] for e,row in zip(expected,matrix)]
        best=max(range(len(scores)),key=lambda j:scores[j]+rng.uniform(-.009,.009))
        visits[best]+=1
        exposure=[a+b for a,b in zip(exposure,matrix[best])]
    return rng.choices(candidates,weights=visits,k=1)[0]

class StrategicGame(SoloGame):
    def _prepare(self):
        if not hasattr(self,'history'):
            self.history=[]
        if getattr(self,'selected',None):
            self.history=(self.history+[self.selected])[-6:]
        super()._prepare()
        self.profiles[BOT]['nickname']='博弈对手'
        if self.phase=='selecting':
            self.bot_entry=pick(self.state,self.self_id,self.history,self.rng)

class EasyGame(SoloGame):
    def _prepare(self):
        super()._prepare()
        self.profiles[BOT]['nickname'] = '入门陪练'

GAMES = {0: EasyGame, 1: StandardGame, 2: StrategicGame}
