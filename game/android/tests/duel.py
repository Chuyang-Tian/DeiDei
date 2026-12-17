import sys,random,time,tempfile,zipfile
from collections import Counter
tmp=tempfile.TemporaryDirectory()
zipfile.ZipFile('web/game.zip').extractall(tmp.name)
sys.path[:0]=[tmp.name,tmp.name+'/core',tmp.name+'/runtime']
from strategy import GAMES,BOT
from standard import pick
from deidei_core.api import list_options
def play(seed,old):
    rng=random.Random(10000+seed)
    bot=random.Random(seed)
    g=GAMES[int(sys.argv[2]) if len(sys.argv)>2 else 2](dict(profile_id='tester',nickname='测试',avatar_id='leaf'),rng=bot,token_rng=random.Random(seed+100),submit_delay=0,reveal_delay=0)
    prev=last=None
    for i in range(80):
        if g.phase=='selecting':
            locked=g.bot_entry
            legal=[o['entry_id'] for o in g.options if o['available']]
            threats={o['entry_id'] for o in list_options(g.state,BOT) if o['available']}
            choice=pick(legal,threats,last,prev,rng) if old else rng.choice(legal)
            g.submit(g.view_id,choice)
            assert g.bot_entry==locked
            prev=choice
        else:prev=None
        last=g.bot_entry
        assert g.get_view()['phase']=='revealed'
        v=g.get_view()
        if v['phase']=='result':return v['outcome']['winner_id']
    return 'timeout'
for old in (True,False):
    t=time.time()
    print('v03' if old else 'random',Counter(play(i,old) for i in range(int(sys.argv[1]))),time.time()-t,flush=True)
