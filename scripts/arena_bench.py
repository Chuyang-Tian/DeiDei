"""python scripts/arena_bench.py --pairs 100 --seed 12000"""
import argparse
from collections import Counter
from pathlib import Path
import sys
from time import monotonic
root = Path(__file__).resolve().parents[1] / 'game'
sys.path[:0] = [str(root/'core'), str(root/'runtime')]
from deidei_runtime.arena import duel, LEVELS

def report(left, right, pairs, seed):
    counts = Counter()
    t = monotonic()
    for i in range(pairs):
        for seat in (0, 1):
            a,b = (left,right) if not seat else (right,left)
            r = duel(a,b,seed+i)
            winner = r['winner']
            counts['draw' if not winner else 'win' if (winner=='left') == (seat==0) else 'loss'] += 1
            counts['limit'] += r['limit']
        if (i+1)%25 == 0 or i+1 == pairs:
            print(left, right, i+1, counts, round(monotonic()-t,1),flush=True)

if __name__ == '__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--pairs',type=int,default=50)
    p.add_argument('--seed',type=int,default=12000)
    p.add_argument('--left',choices=LEVELS,default='master')
    p.add_argument('--right',choices=LEVELS,default='pressure')
    opts=p.parse_args()
    report(**vars(opts))
