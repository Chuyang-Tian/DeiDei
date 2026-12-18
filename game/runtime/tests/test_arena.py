import unittest

from deidei_core.api import new_match
from deidei_runtime import arena, master, strategy
from deidei_runtime.worker import Worker


class TestArena(unittest.TestCase):
    def test_same_seed_and_separate_information(self):
        a = 'turn=1 -> Charge\nopp_last=Def & can=Bi -> Bi\n* -> Def'
        b = 'turn=1 -> Def\n* -> Charge'
        out = arena.duel(a,b,7)
        self.assertEqual(out['winner'], 'left')
        self.assertEqual([[m['entry'] for m in r] for r in out['rounds']],
                         [['Charge','Def'],['Bi','Charge']])
        self.assertEqual(arena.duel('master','pressure',21),arena.duel('master','pressure',21))
        for enemy in ('rookie','master','* -> Cloud'):
            match = arena.duel('* -> JuYan Def:3 Cloud:2',enemy,13)
            self.assertEqual(match['rounds'][0][0],arena.duel('* -> JuYan Def:3 Cloud:2',b,13)['rounds'][0][0])

    def test_illegal_output_forfeits_without_fallback(self):
        for bad in ('turn=1 -> Bi\n* -> Def', 'turn=2 -> Def', '* -> NieXiang'):
            out = arena.duel(bad,'* -> Charge',8)
            self.assertEqual(out['forfeits'], ['left'])
            self.assertEqual(out['winner'], 'right')
            self.assertEqual(len(out['rounds']), 1)
            self.assertEqual(out['rounds'][0][1]['dd'], 0)
        both = arena.duel('* -> Bi','* -> Pragon',1)
        self.assertEqual(both['forfeits'], ['left', 'right'])
        self.assertIsNone(both['winner'])
        repeat = arena.duel('* -> Def','* -> LiQiang',1)
        self.assertEqual(repeat['forfeits'], ['right'])
        self.assertEqual(len(repeat['rounds']), 2)

    def test_weighted_illegal_move_is_not_filtered(self):
        bad = arena.duel('* -> Bi Def','* -> SelfBi',1)
        self.assertEqual(bad['winner'], 'right')
        self.assertEqual(bad['rounds'][0][0]['entry'], 'Bi')
        good = arena.duel('* -> Bi Def','* -> SelfBi',0)
        self.assertEqual(good['winner'], 'left')
        self.assertNotIn('forfeits', good)

    def test_recovery(self):
        out = arena.duel('can=Bi -> Bi\nturn=1 -> ZengYi\n* -> Def','* -> Def',8)
        self.assertTrue(out['limit'])
        self.assertEqual(len(out['rounds']),40)
        self.assertIsNone(out['rounds'][1][0]['entry'])
        self.assertEqual(out['rounds'][2][0]['entry'],'Def')
        tie = arena.duel('* -> SelfBi','* -> SelfBi',1)
        self.assertIsNone(tie['winner'])
        self.assertFalse(tie['limit'])

    def test_invalid_programs_and_seed(self):
        for code in ('', 'a()', '* -> Mystery', 'last=Def -> Bi:0', '* -> Bi:100',
                     'turn==2 -> Charge', 'opp_move=Bi -> Def', 'x'*1401, '* -> Def\n'*33):
            with self.subTest(code=code), self.assertRaises(ValueError):
                arena.validate(code)
        with self.assertRaisesRegex(ValueError,'LINE_2'):
            arena.validate('# first\n* -> missing')
        for seed in (True, -1, 2**31, 0.1):
            with self.assertRaises(ValueError):
                arena.duel('master','standard',seed)

    def test_cached_old_payoffs_match_original(self):
        state = new_match([master.BOT,master.RIVAL],'arena')
        for a,b in [('SelfBi','Cloud'),('Def','Charge'),('Cloud','SelfBi')]:
            self.assertEqual(master.pair(master.key(state),a,b)[1],
                             strategy.payoff(state,master.RIVAL,a,b))
        w = master.robust_mix([[1.,-1.],[-1.,1.]],[.5,.5])
        self.assertAlmostEqual(w[0],.5)

    def test_worker_public_view_and_separate_arena(self):
        worker = Worker()
        def request(op,**kw):
            return worker.handle(dict(v=1,id='t',op=op,payload=kw))
        view = request('start_solo',profile_id='me',nickname='Player',avatar_id='leaf',
                       difficulty='master')['data']
        self.assertIn('大师对手',[p['nickname'] for p in view['participants']])
        self.assertIsNone(view['public_round'])
        locked = worker.solo.bot_entry
        self.assertIn(locked,master.legal(worker.solo.state,master.BOT))
        self.assertTrue(request('arena',left='* -> Cloud',right='* -> SelfBi',seed=0)['ok'])
        self.assertEqual(locked,worker.solo.bot_entry)
        self.assertEqual(request('get_view')['data']['view_id'],view['view_id'])
        self.assertEqual(request('arena',code='* -> X')['error']['code'],'LINE_1')

    def test_ranked_baseline(self):
        # Regression guard on a fixed small set; not a statistical guarantee.
        wins = sum(arena.duel('master','pressure',i)['winner']=='left' for i in range(12))
        self.assertGreater(wins,5)
