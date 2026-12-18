import random
import unittest

from deidei_core.api import new_match, resolve_round
from deidei_runtime import arena, equilibrium, master
from deidei_runtime.worker import Worker


class TestEquilibrium(unittest.TestCase):
    def test_every_opening_distribution_is_legal_on_replay(self):
        self.assertEqual(set(equilibrium.BOOK['']), {'Charge', 'TianLiJun', 'Cloud'})
        self.assertEqual(len(equilibrium.BOOK), 64)
        for key, weights in equilibrium.BOOK.items():
            with self.subTest(history=key):
                state = new_match([master.BOT, master.RIVAL], 'book')
                history = []
                for pair in key.split():
                    a, b = pair.split('/')
                    history.append((a, b))
                    out = resolve_round(state, {master.BOT: a, master.RIVAL: b}, {})
                    self.assertTrue(out['ok'])
                    state = out['next_state']
                    self.assertEqual(state['status'], 'playing')
                self.assertTrue(set(weights) <= set(master.legal(state, master.BOT)))
                self.assertGreater(min(weights.values()), 0)
                self.assertAlmostEqual(sum(weights.values())/1e8, 1, places=6)
                self.assertIn(equilibrium.pick(state, history, random.Random(7)), weights)

    def test_private_randomness_and_recovery(self):
        control = arena.duel('counter', 'equilibrium', 19)
        self.assertNotIn('forfeits', control)
        self.assertEqual(control, arena.duel('counter', 'equilibrium', 19))
        one = arena.duel('equilibrium', 'master', 34)
        self.assertEqual(one, arena.duel('equilibrium', 'master', 34))
        other = arena.duel('equilibrium', '* -> SelfBi', 34)
        self.assertEqual(one['rounds'][0][0]['entry'], other['rounds'][0][0]['entry'])
        self.assertNotIn('forfeits', one)
        out = arena.duel('equilibrium', 'turn=1 -> ZengYi\n* -> Charge', 0)
        self.assertIsNone(out['rounds'][1][1]['entry'])
        self.assertNotIn('forfeits', out)
        invalid = arena.duel('* -> Bi', 'equilibrium', 12)
        self.assertEqual(invalid['forfeits'], ['left'])
        self.assertEqual(invalid['winner'], 'right')

    def test_locks_before_human_input(self):
        worker = Worker()
        result = worker.handle(dict(v=1, id='test', op='start_solo', payload=dict(
            profile_id='me', nickname='Player', avatar_id='leaf', difficulty='equilibrium')))
        self.assertTrue(result['ok'])
        self.assertIn('九拍对手', [p['nickname'] for p in result['data']['participants']])
        self.assertIn(worker.solo.bot_entry, equilibrium.BOOK[''])
        self.assertIsNone(result['data']['public_round'])
