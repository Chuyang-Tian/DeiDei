"""Finite opening book followed by a public-information mixed strategy."""
from functools import lru_cache
import json

from . import master
from .equilibrium_book import BOOK
from .solo import SoloGame


@lru_cache(2048)
def policy(serial, history):
    """Model a resource-aware opponent from their public side of the board.

    The model is the same for every rival. Only deterministic distributions
    are evaluated, with no access to the rival's identity, move or RNG.
    """
    state = json.loads(serial)
    mirrored = master.position(state, master.RIVAL, master.BOT)
    enemy = master.key(mirrored)
    mine = master.legal(state, master.BOT)
    theirs, model = master.policy(enemy, tuple((b, a) for a, b in history))
    prior = master.forecast(state, mine, theirs, history)
    pred = [.85*x + .15*y for x, y in zip(model, prior)]
    # Reuse the mirrored matrix. The first score is antisymmetric.
    matrix = [[-master.pair(enemy, b, a)[0] for b in theirs] for a in mine]
    return mine, master.robust_mix(matrix, pred, risk=.13)


def pick(state, history, rng, *, use_book=True):
    if state['players'][master.BOT]['zeng_state'] == 'recovery':
        return None
    if use_book and len(history) <= 3:
        line = ' '.join(f'{a}/{b}' for a, b in history)
        book = BOOK.get(line)
        if book:
            return rng.choices(list(book), list(book.values()))[0]
    moves, weights = policy(master.key(state), tuple(history[-12:]))
    return rng.choices(moves, weights)[0]


class EquilibriumGame(SoloGame):
    def _choose_bot(self):
        self.profiles[master.BOT]['nickname'] = '九拍对手'
        history = []
        for result in self.resolutions[-12:]:
            actions = result['ledger']['actions']
            history.append(tuple(None if actions[p]['is_recovery'] else actions[p]['entry_id']
                                 for p in (master.BOT, self.self_id)))
        return pick(master.position(self.state, master.BOT, self.self_id), history, self.rng)
