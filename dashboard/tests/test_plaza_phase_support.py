"""Receipt pairing tests. No CTM solver calls or recording changes."""
from contextlib import closing
from datetime import datetime, timezone
import json
from math import ceil
from pathlib import Path
import sqlite3
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2]/'scripts'))
import sr436_plaza_phase_support as audit
from sr436_phase_gaps import Reading


def reading(t, color, update, session='a', ready=True):
    return Reading(t, session, ready, color, update, '', '')


class PhaseEndings(unittest.TestCase):
    def test_repeated_color_receipt_does_not_start_a_second_green(self):
        first = [reading(0, 'R', 0), reading(2, 'G', 1), reading(4, 'G', 3),
                 reading(8, 'G', 3), reading(10, 'Y', 10.1), reading(15, 'R', 14)]
        e, = audit.endings(first, 0)
        self.assertEqual((e['onset'], e['lastGreen'], e['firstPoll']), (1, 3, 2))
        self.assertAlmostEqual(e['yellowLead'], .1)
        self.assertTrue(audit.together(e, dict(e, onset=2)))
        self.assertFalse(audit.together(e, dict(e, red=e['red']+.001)))
        self.assertFalse(audit.together(e, dict(e, yellow=e['yellow']+.001)))
        truncated, = audit.endings(first[1:], 0)
        self.assertIsNone(truncated['onset'])

    def test_invalid_pairing_fails_closed(self):
        baseline = reading(0, 'G', 0)
        for other in [reading(2, 'R', 1), reading(1, 'Y', -1),
                      reading(2, 'G', 0, 'b'), reading(3, 'Y', 1, ready=False)]:
            with self.assertRaises(ValueError):
                audit.endings([baseline, other], 0)

    def test_missing_other_phases_do_not_count_as_reported_red(self):
        times = [0, 4, 8, 11, 14, 18, 22]
        pair = [reading(t, 'G' if t < 14 else 'Y' if t < 18 else 'R',
                        0 if t < 14 else 13.2 if t < 18 else 17.1) for t in times]
        polls = [(t,) for t in times]
        channels = {p: pair if p in (2, 6) else [reading(t, 'R', 0) for t in times]
                    for p in range(1, 9)}
        end, = audit.endings(pair, 0)
        clock = ['?GRRRG?R']*14+['?YRRRY?R']*4+['RRRRRRRR']*5

        def tail():
            return audit.window(end, end, polls, channels, clock, 0, 10)

        self.assertTrue(tail()['compatible'])
        self.assertFalse(tail()['verifiedOtherChannels'])
        self.assertEqual(tail()['otherUnresolved'], 10)
        clock[10] = 'RGRGRGRR'
        self.assertFalse(tail()['compatible'])
        clock[10] = 'RRRRRGRR'
        self.assertEqual(tail()['inconsistent']['2'], 1)
        self.assertFalse(tail()['compatible'])
        clock[10] = '?GRRRG?R'
        channels[3][3] = reading(11, 'G', 10)
        self.assertFalse(tail()['compatible'])

    def test_refresh_breaks_continuous_unchanged_cache(self):
        pair = [reading(t, c, u) for t, c, u in [(0, 'G', 0), (5, 'G', 4), (8, 'Y', 8),
                                                 (12, 'R', 12), (13, 'R', 12)]]
        polls = [(s.stamp,) for s in pair]
        channels = {p: pair if p in (2, 6) else [reading(t, 'R', 0) for t, in polls]
                    for p in range(1, 9)}
        end, = audit.endings(pair, 0)
        clock = ['RGRRRGRR']*8+['RYRRRYRR']*4+['RRRRRRRR']
        tail = audit.window(end, end, polls, channels, clock, 0, 10)
        self.assertFalse(tail['greenRepeats'])
        self.assertFalse(tail['compatible'])


@unittest.skipUnless(all(p.is_file() for p in (audit.RECORD, audit.SIGNALS, audit.GAPS,
                                               audit.RECEIPTS, audit.NOV/'raw.sqlite3')),
                     'Private November signal archive unavailable')
class PhaseArchive(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.study = audit.build()
        source = audit.load(audit.RECORD)
        cls.start = source['start']
        cls.site = source['network']['sites'][4]
        with closing(sqlite3.connect((audit.NOV/'raw.sqlite3').resolve().as_uri()+'?mode=ro', uri=True)) as db:
            db.execute('PRAGMA query_only=ON')
            cls.samples = [(t-cls.start, json.loads(p)['phases']) for t, p in db.execute(
                'SELECT received,payload FROM phase_samples WHERE site=? AND received BETWEEN ? AND ? '
                'ORDER BY received', (cls.site['id'], cls.start-10, cls.start+3610))]

    def test_independent_joint_yellow_and_red_receipts(self):
        self.assertEqual(datetime.fromtimestamp(self.start, timezone.utc).date().isoformat(), '2026-11-24')
        self.assertEqual(len(self.samples), self.study['polls'])
        times = {}
        for k in ('2', '6'):
            records = [sample[k] for _, sample in self.samples]
            updates = [records[0]]+[r for x, r in zip(records, records[1:]) if r['status'] != x['status']]
            times[k] = {(a['received_at']-self.start, b['received_at']-self.start)
                        for a, b in zip(updates, updates[1:])
                        if a['status'] == 'YELLOW' and b['status'] == 'RED'}
        both = times['2'] & times['6']
        self.assertEqual([len(times['2']), len(times['6']), len(both)], [17, 16, 15])
        self.assertEqual(both, {(e['2']['yellow'], e['6']['red'])
                               for e in self.study['events'] if e['paired']})
        for half in ('early', 'later'):
            side = lambda t: (t < 1800) == (half == 'early')
            stats = self.study[half]
            self.assertEqual(stats['paired'], sum(side(y) for y, _ in both))
            self.assertEqual(stats['comparableStarts'], 7)
            self.assertEqual(stats['simultaneousStarts'], 0)
            self.assertEqual(stats['reported'], 5)
            self.assertEqual(stats['disagreements'], 0)
            self.assertEqual(stats['allOtherRed'], 1)
        self.assertEqual(self.study['missing']['fullySupported'], 0)

    def test_channel_ages_and_hypothetical_clock(self):
        case = self.study['focus']
        a, b = case['first'], case['end']
        t, channels = max(((t, c) for t, c in self.samples if t < case['yPoll']), key=lambda v: v[0])
        self.assertEqual(t, case['lastCachedPoll'])
        for k in range(1, 9):
            channel = case['channels'][str(k)]
            age = t-(channels[str(k)]['received_at']-self.start)
            self.assertGreater(age, audit.FRESH)
            self.assertAlmostEqual(channel['lastAge'], age)
            self.assertFalse(channel['freshAtLastPoll'])
        self.assertEqual(case['reasons']['2'], {'expired': 26, 'ahead': 5})
        self.assertEqual(case['reasons']['6'], {'expired': 10, 'ahead': 5})
        self.assertEqual(case['whollyUnknown'], 15)
        self.assertLess(case['maxSpacing'], 6)
        clock = [s for n, s in audit.load(audit.SIGNALS)['sites'][4]['replay'] for _ in range(n)]
        focus = next(e for e in self.study['events'] if e.get('tail', {}).get('first') == a)
        self.assertEqual(ceil(focus['2']['red']), b)
        self.assertAlmostEqual(focus['2']['yellow']-case['yPoll'], .011536, places=5)
        self.assertGreater(case['redPoll'], focus['2']['red'])
        for k in ('2', '6'):
            unknown = {'G': 0, 'Y': 0}
            for e in self.study['events']:
                if not e['paired']:
                    continue
                n = ceil(e[k]['red'])
                for t in range(n-31, n):
                    hypothesis = 'G' if t < e[k]['yellow'] else 'Y'
                    actual = clock[t][int(k)-1]
                    if actual == '?':
                        unknown[hypothesis] += 1
                    else:
                        self.assertEqual(hypothesis, actual)
            self.assertEqual(self.study['missing']['conditional'][k], unknown)

    def test_saved_source_and_analysis(self):
        if not audit.TARGET.is_file():
            self.skipTest('Private study file unavailable')
        result = audit.load(audit.TARGET)
        for p, h in result.pop('source').items():
            self.assertEqual(audit.digest(audit.ROOT/p), h)
        self.assertEqual(result, self.study)
