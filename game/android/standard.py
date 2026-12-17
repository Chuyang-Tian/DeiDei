"""Local duel policy. Inputs stop at the last revealed turn."""
from deidei_core.api import list_options
from deidei_runtime.solo import SoloGame

def pick(legal, threats, last, previous, rng):
    weights = {move: 0.08 for move in legal}
    if not weights:
        return None
    def favor(score, *moves):
        for move in moves:
            if move in weights:
                weights[move] += score

    # Low-risk growth when the opponent cannot afford a basic attack.
    pressure = bool(threats & {'Bi','Xiao','Three','Pragon','NieXiang','FreeThree','BombPragon','BombVolvo'})
    favor(2 if pressure else 8, 'Charge')
    favor(6 if pressure else 2, 'Def')
    favor(4 if pressure else 2, 'Absorb','Cloud')
    favor(5 if pressure else 1, 'Reflect')
    favor(1.4, 'JuYan','Bomb')
    favor(3 if pressure else 6, 'Bi','Xiao')
    favor(7, 'Three','Pragon','Volvo','BigBi')
    favor(13, 'ZhangXinWei','FreeThree','BombPragon','BombVolvo','ZengRewardBigBi')
    favor(22, 'NieXiang','RotateThree','FlipVolvo','FreeRotateThree','BombFlipVolvo','Shell')
    if 'NieXiang' in threats:
        favor(12, 'NieXiangDef','Reflect')
    if 'Three' in threats or 'FreeThree' in threats:
        favor(5, 'ThreeDef')
    if 'BigBi' in threats:
        favor(5, 'Def','Absorb')
    if last:
        favor(5, 'LiQiang')
    if last in ('Charge','Def','Absorb','Cloud','Reflect'):
        favor(6, 'LiQiang')
    if last == 'Charge':
        favor(6, 'Bi','Xiao','Absorb')
    if last in ('Absorb','Cloud','Reflect'):
        favor(3, 'SelfBi')
    else:
        weights.pop('SelfBi', None)
    if previous in weights:
        weights[previous] *= 0.12
    return rng.choices(list(weights), weights=list(weights.values()), k=1)[0] if weights else None

class StandardGame(SoloGame):
    def _prepare(self):
        last = getattr(self, 'selected', None)
        previous = getattr(self, 'bot_entry', None)
        super()._prepare()
        self.profiles['bot_local']['nickname'] = '策略对手'
        if self.phase == 'selecting':
            legal = [o['entry_id'] for o in list_options(self.state,'bot_local') if o['available']]
            threats = {o['entry_id'] for o in self.options if o['available']}
            self.bot_entry = pick(legal, threats, last, previous, self.rng)
