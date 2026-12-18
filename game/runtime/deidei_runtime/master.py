"""Simultaneous duels. Only public state and previously revealed entries are inputs."""
from collections import Counter
from functools import lru_cache
from itertools import product
import json
from deidei_core.api import list_options, resolve_round
from .opponent import needs_token
from .solo import SoloGame
from .strategy import BOT, PRIOR, repeats, value

RIVAL = 'rival'


def position(state, me, other):
    """Canonicalize seat names so color and match UUID cannot affect decisions."""
    p, q = state['players'][me], state['players'][other]
    return dict(state, roster=[BOT, RIVAL], active_ids=[BOT, RIVAL],
                players={BOT: p, RIVAL: q})


def legal(state, pid):
    return [o['entry_id'] for o in list_options(state, pid) if o['available']] or [None]


def strength(p):
    dd = int(p['dd6']) / 6
    return (value(p) + .08 * (p['zeng_state'] == 'unused')
            + .08 * (not int(p['cloud_uses'])) + .04 * (not int(p['tian_uses']))
            + .12 * (int(p['nx_charge']) >= 4) + .07 * (dd >= 2)
            + .11 * (p['enhanced_xiao'] and dd >= 1/3)
            + .08 * (int(p['lightning']) >= 3) + .09 * (dd >= 6))


def key(state):
    return json.dumps(state, separators=(',', ':'))


@lru_cache(40000)
def pair(serial, a, b):
    # Only immutable, deterministic scores are shared across matches.
    state = json.loads(serial)
    moves = {k: m for k, m in ((BOT, a), (RIVAL, b)) if m}
    branches = [k for k, m in moves.items() if needs_token(m, state['players'][k])]
    score = old = 0.
    for bits in product((0, 1), repeat=len(branches)):
        result = resolve_round(state, moves, dict(zip(branches, bits)))
        nxt = result['next_state']
        if nxt['status'] == 'finished':
            win = nxt['winner_id']
            score += {BOT: 1, RIVAL: -1, None: 0}[win]
            old += {BOT: 1, RIVAL: -1.18, None: 0}[win]
        else:
            p, q = nxt['players'][BOT], nxt['players'][RIVAL]
            score += max(-.72, min(.72, strength(p) - strength(q)))
            old += max(-.5, min(.5, value(p) - value(q)))
    n = 2 ** len(branches)
    return score/n, old/n


def opening(history, rng):
    # Counter a common charge / attack / punish line, without identifying a bot.
    if not history:
        return rng.choices(['JuYan', 'Charge', 'Def', 'Cloud'], [54, 26, 13, 7])[0]
    main = [('JuYan', 'Charge'), ('Def', 'Bi'), ('Charge', 'LiQiang'), ('Def', 'Bi')]
    if history == main[:len(history)]:
        return ['JuYan', 'Def', 'Charge', 'Def', 'Xiao'][len(history)]
    if history[0][1] in ('Def', 'Cloud', 'JuYan'):
        side = [('JuYan', history[0][1]), ('Def', 'LiQiang'), ('Def', 'Bi'),
                ('Charge', 'Charge'), ('Def', 'Bi')]
        if history == side[:len(history)]:
            return ['JuYan', 'Def', 'Def', 'Charge', 'Def', 'Xiao'][len(history)]
    return None


def forecast(state, mine, theirs, history):
    """Prior, recent frequencies and conditional replies to our last action."""
    me, opp = state['players'][BOT], state['players'][RIVAL]
    past = history[-12:]
    count = Counter(b for a, b in past)
    follow = Counter(past[i+1][1] for i in range(len(past)-1) if past[i][0] == past[-1][0])
    def weight(b):
        w = PRIOR.get(b, 2)
        if b == 'LiQiang':
            w = 16 if any(repeats(me, a) for a in mine) else 1
        if b == 'SelfBi' and me['last_actual_move'] in ('Reflect', 'Cloud', 'Absorb'):
            w += 6
        if b == 'NieXiangDef' and 'NieXiang' in mine:
            w += 22
        if b == 'Bi' and int(me['dd6']) == 0:
            w += 16
        if b == 'Def' and 'Bi' in mine:
            w += 8
        if b == 'Charge' and not set(mine).intersection(('Xiao','Bi','NieXiang','FreeThree')):
            w += 20
        if repeats(opp, b) and 'LiQiang' in mine:
            w *= .42
        return w + 7*count[b] + 13*follow[b]
    weights = list(map(weight, theirs))
    return [w/sum(weights) for w in weights]


def robust_mix(matrix, prior, risk=.42):
    """Regret matching vs a mixture of the forecast and an adversarial reply."""
    nr, nc = len(matrix), len(prior)
    mean = [sum(x*y for x, y in zip(row, prior)) for row in matrix]
    regrets = [0.] * nr
    replies = [0.] * nc
    total = [0.] * nr
    def normalize(v):
        s = sum(v)
        return [x/s for x in v] if s else [1/len(v)]*len(v)
    for step in range(80):
        x, y = normalize(regrets), normalize(replies)
        scores = [(1-risk)*m + risk*sum(v*p for v,p in zip(row,y))
                  for m,row in zip(mean,matrix)]
        cols = [sum(p*v for p,v in zip(x,col)) for col in zip(*matrix)]
        avg = sum(p*v for p,v in zip(x,scores))
        reply = sum(p*v for p,v in zip(y,cols))
        regrets = [max(0., r+v-avg) for r,v in zip(regrets,scores)]
        replies = [max(0., r+reply-v) for r,v in zip(replies,cols)]
        total = [t+(step+1)*p for t,p in zip(total,x)]
    return normalize(total)


@lru_cache(1024)
def policy(serial, history):
    state = json.loads(serial)
    mine, theirs = legal(state, BOT), legal(state, RIVAL)
    prior = forecast(state, mine, theirs, history)
    matrix = [[pair(serial, a, b)[0] for b in theirs] for a in mine]
    return mine, robust_mix(matrix, prior)


def pick(state, history, rng):
    if state['players'][BOT]['zeng_state'] == 'recovery':
        return None
    move = opening(history, rng)
    if move and move in legal(state, BOT):
        return move
    # At equal low stock, a boosted cut punishes charging and all ordinary
    # guards. Keep counters in the mix since an opponent can still attack.
    me, opp = state['players'][BOT], state['players'][RIVAL]
    if (me['enhanced_xiao'] and 2 <= int(me['dd6']) <= 6
            and int(opp['dd6']) <= 6 and int(opp['nx_charge']) < 4
            and not opp['latest_copyable_move'] and opp['last_actual_move'] in ('Charge', 'Def')
            and int(opp['lightning']) < 3 and not int(opp['mature_bombs'])
            and opp['zeng_state'] not in ('ready','recovery') and rng.random() < .67):
        return 'Xiao'
    moves, weights = policy(key(state), tuple(history[-12:]))
    return rng.choices(moves, weights)[0]


class MasterGame(SoloGame):
    def _choose_bot(self):
        self.profiles[BOT]['nickname'] = '大师对手'
        history = []
        for result in self.resolutions[-12:]:
            actions = result['ledger']['actions']
            history.append(tuple(None if actions[p]['is_recovery'] else actions[p]['entry_id']
                                 for p in (BOT, self.self_id)))
        return pick(position(self.state, BOT, self.self_id), history, self.rng)
