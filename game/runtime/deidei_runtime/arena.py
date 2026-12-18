"""Bounded rule programs, independent random streams and reproducible duels."""
import operator
import random
import re
from functools import lru_cache
from deidei_core.api import new_match, resolve_round
from deidei_core.entries import ENTRY_MAP
from . import equilibrium, master, standard, strategy
from .opponent import needs_token

SEATS = ('left', 'right')
LEVELS = ('rookie', 'standard', 'pressure', 'master', 'equilibrium', 'counter')
OPS = {'=': operator.eq, '!=': operator.ne, '<': operator.lt, '<=': operator.le,
       '>': operator.gt, '>=': operator.ge}
NUMBERS = ('dd', 'nx', 'bombs', 'light', 'boost', 'liq', 'copy', 'cloud')
FIELDS = {'turn', 'last', 'opp_last', *NUMBERS, *('opp_'+k for k in NUMBERS)}


def condition(term):
    if term == '*':
        return lambda env: True
    match = re.fullmatch(r'(\w+)\s*(<=|>=|!=|=|<|>)\s*([\w.]+)', term, re.ASCII)
    if not match:
        raise ValueError()
    key, op, rhs = match.groups()
    if key in ('can', 'opp_can'):
        if op not in ('=', '!=') or rhs not in ENTRY_MAP:
            raise ValueError()
        return lambda env: (rhs in env[key]) == (op == '=')
    if key not in FIELDS:
        raise ValueError()
    if key in ('last', 'opp_last'):
        if op not in ('=', '!=') or rhs not in (*ENTRY_MAP, 'none'):
            raise ValueError()
    else:
        if not re.fullmatch(r'[0-9]{1,4}(?:\.[0-9]{1,4})?', rhs):
            raise ValueError()
        rhs = float(rhs)
    return lambda env: OPS[op](env[key], rhs)


@lru_cache(128)
def compile_rules(code):
    if not code or len(code.encode()) > 1400 or len(code.splitlines()) > 32:
        raise ValueError('PROGRAM_SIZE')
    rules = []
    for number, line in enumerate(code.splitlines(), 1):
        row = line.partition('#')[0].strip()
        if not row:
            continue
        try:
            expr, entries = row.split('->')
            tests = [condition(t.strip()) for t in expr.split('&')]
            actions = []
            for word in entries.split():
                name, sep, weight = word.partition(':')
                if name not in ENTRY_MAP or (sep and not re.fullmatch('[1-9][0-9]?', weight)):
                    raise ValueError()
                actions.append((name, int(weight or '1')))
            if not actions or len(actions) > 33 or len(tests) > 10:
                raise ValueError()
            rules.append((tests, actions))
        except ValueError:
            raise ValueError(f'LINE_{number}') from None
    if not rules:
        raise ValueError('PROGRAM_EMPTY')
    return rules


def validate(code):
    if type(code) is not str:
        raise ValueError('PROGRAM_EMPTY')
    if code not in LEVELS:
        compile_rules(code)


def custom(code, state, mine, theirs, history, rng):
    env = {'turn': int(state['turn_index']), 'can': mine, 'opp_can': theirs}
    for i, (player, prefix) in enumerate(((master.BOT, ''), (master.RIVAL, 'opp_'))):
        p = state['players'][player]
        values = [int(p['dd6'])/6, int(p['nx_charge']), int(p['mature_bombs']),
                  int(p['lightning']), int(p['enhanced_xiao']), int(not p['liq_used']),
                  int(bool(p['latest_copyable_move']) and not p['zhang_used']),
                  int(not int(p['cloud_uses']))]
        env.update({prefix+k: v for k,v in zip(NUMBERS, values)})
        env[prefix+'last'] = (history[-1][i] if history else None) or 'none'
    for tests, actions in compile_rules(code):
        if all(test(env) for test in tests):
            # Draw exactly once. Availability is a constraint on the submitted
            # move, not a filter that can silently improve a program.
            moves, weights = zip(*actions)
            return rng.choices(moves, weights)[0]
    return None


def choose(code, state, history, rng):
    if code in ('equilibrium', 'counter'):
        return equilibrium.pick(state, history, rng, use_book=code == 'equilibrium')
    if code == 'master':
        return master.pick(state, history, rng)
    mine = master.legal(state, master.BOT)
    if mine == [None]:
        return None
    theirs = master.legal(state, master.RIVAL)
    if code == 'rookie' or (theirs == [None] and code in ('pressure', 'standard')):
        # Older bots fall back to SoloGame during the human's forced recovery.
        return rng.choice(mine)
    if code == 'standard':
        prev, last = history[-1] if history else (None, None)
        return standard.pick(mine, set(theirs), last, prev, rng)
    if code == 'pressure':
        s = master.key(state)
        return strategy.pick(state, master.RIVAL, [b for a,b in history if b][-6:], rng,
                             lambda a,b: master.pair(s, a, b)[1])
    return custom(code, state, mine, theirs, history, rng)


def duel(left, right, seed):
    validate(left)
    validate(right)
    if type(seed) is not int or not 0 <= seed <= 2**31-1:
        raise ValueError('INVALID_SEED')
    streams = [random.Random(3*seed+i) for i in range(3)]
    state = new_match(list(SEATS), 'arena')
    replay = []
    histories = [[], []]
    for _ in range(40):
        decisions = [choose(c, master.position(state, SEATS[i], SEATS[1-i]), histories[i], streams[i])
                     for i,c in enumerate((left, right))]
        invalid = [pid for pid, m in zip(SEATS, decisions)
                   if m not in master.legal(state, pid)]
        if invalid:
            # Check both outputs before settling either move. Forced recovery
            # has [None] as its only legal choice and requires no submission.
            replay.append([{'entry': m, 'actual': None, 'invalid': p in invalid,
                            'dd': int(state['players'][p]['dd6'])}
                           for p,m in zip(SEATS,decisions)])
            return {'winner': next((p for p in SEATS if p not in invalid), None),
                    'forfeits': invalid, 'limit': False, 'seed': seed, 'rounds': replay}
        entries = {pid: m for pid,m in zip(SEATS, decisions) if m}
        tokens = {pid: streams[2].randrange(2) for pid,m in entries.items()
                  if needs_token(m, state['players'][pid])}
        result = resolve_round(state, entries, tokens)
        if not result['ok']:
            raise ValueError('INVALID_DECISION')
        actions = result['ledger']['actions']
        state = result['next_state']
        for i in range(2):
            histories[i].append((decisions[i], decisions[1-i]))
        replay.append([{'entry': m, 'actual': actions[p]['branch'] or actions[p]['actual_move'],
                        'dd': int(state['players'][p]['dd6'])}
                       for p,m in zip(SEATS,decisions)])
        if state['status'] == 'finished':
            break
    return {'winner': state['winner_id'], 'limit': state['status'] != 'finished',
            'seed': seed, 'rounds': replay}


def run(payload):
    if set(payload) == {'code'}:
        validate(payload['code'])
        return True
    if set(payload) != {'left', 'right', 'seed'}:
        raise ValueError('INVALID_REQUEST')
    return duel(**payload)
