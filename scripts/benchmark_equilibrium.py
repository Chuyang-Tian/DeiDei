"""Seed-paired, local arena evaluation. Never writes the user's leaderboard."""
import argparse
from collections import Counter
import json
from pathlib import Path
import statistics
import sys

GAME = Path(__file__).resolve().parents[1] / 'game'
sys.path[:0] = [str(GAME / name) for name in ('core', 'runtime')]
from deidei_runtime import arena


def benchmark(rival, start, pairs, book):
    counts = Counter(wins=0, draws=0, losses=0, forfeits=0, rival_forfeits=0)
    scores = []
    for seed in range(start, start + pairs):
        points = 0
        for side in (0, 1):
            players = ['equilibrium' if book else 'counter', rival]
            if side:
                players.reverse()
            result = arena.duel(*players, seed)
            me = arena.SEATS[side]
            invalid = result.get('forfeits', [])
            counts['forfeits'] += me in invalid
            counts['rival_forfeits'] += arena.SEATS[1-side] in invalid
            if result['winner'] == me:
                counts['wins'] += 1
                points += 1
            elif not result['winner'] and not invalid:
                counts['draws'] += 1
                points += .5
            else:
                counts['losses'] += 1
        scores.append(points/2)
    # Paired games share a seed. The sampling unit is one complete pair.
    margin = 1.96 * statistics.stdev(scores) / pairs**.5
    return dict(rival=rival, first_seed=start, pairs=pairs, **counts,
                score=statistics.mean(scores), margin95=round(margin, 5))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('rival', choices=arena.LEVELS)
    parser.add_argument('--start', type=int, default=260000)
    parser.add_argument('--pairs', type=int, default=250)
    parser.add_argument('--no-book', action='store_true')
    args = parser.parse_args()
    if args.pairs < 2 or args.start < 0 or args.start + args.pairs > 2**31:
        parser.error('Expected at least two pairs and valid arena seeds')
    print(json.dumps(dict(book=not args.no_book, **benchmark(
        args.rival, args.start, args.pairs, not args.no_book))))
