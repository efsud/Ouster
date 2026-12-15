"""Synthetic checks of the two-clock movement evidence rules. No recorded tracks."""
from dataclasses import replace
import unittest

from dashboard.movement_phases import summarize
from scripts.sr436_movement_timing import Observation, exclusion, pairs, bounds, supported_color


def sample(xs):
    return [Observation('test', i, '1', i, 1000+i, 1000+i, x, 0.) for i, x in enumerate(xs)]


class Motion(unittest.TestCase):
    def setUp(self):
        self.points = sample([-65, -60, -55, -45, -45, -45, -40, -32, -25, -18, -7,
                              0, 5, 13, 30, 40, 45, 50, 55])

    def test_entry_and_release_are_actual_pairs(self):
        self.assertIsNone(exclusion(self.points, 'WE', 1))
        self.assertEqual(pairs(self.points), {'entry': (7, 8), 'departure': (5, 6)})
        self.assertEqual(bounds(self.points, (5, 6), 1000), (4, 7))
        self.assertIsNone(bounds(self.points, (0, 1), 1000))
        self.assertIsNone(bounds(self.points, (17, 18), 1000, 19))
        self.points[5] = replace(self.points[5], processed=1004.9)
        self.points[6] = replace(self.points[6], processed=1006.1)
        self.assertEqual(bounds(self.points, (5, 6), 1000), (3, 8))
        self.assertIsNone(exclusion(self.points, 'WE', 1))
        self.assertEqual(pairs(self.points)['departure'], 'clockDisagreement')

    def test_stop_order_and_geometric_context(self):
        p = sample([-65, -65, -65, -62, -59, -55, -55, -55, -54, -50, -25, 15, 35])
        self.assertEqual(pairs(p)['departure'], (8, 9))
        self.assertEqual(pairs(sample([-70, -65, -60, -55, -20]))['departure'], 'noStop')
        self.assertEqual(pairs(sample([-75, -75, -75, -70, -50, -25]))['departure'], 'noStop')
        self.assertEqual(pairs(sample([-65]*10))['entry'], 'noEntryPair')
        self.assertEqual(pairs(sample([-23, -45, -22]))['entry'], 'noEntryPair')
        self.assertEqual(pairs(sample([-50]*3+[-45]*22+[-44, -43, -42, -37, -32, -25]))['departure'], (27, 28))
        self.assertEqual(pairs(sample([-50]*3+list(range(-47, -24))))['departure'], 'noStop')

    def test_production_guard_stays_in_place(self):
        fragment = {'movement': {'movement': 'WE', 'role': 'through'}, 'key': ('test', 'x', '1'),
                    'points': [(p.processed, p.x, p.y) for p in self.points]}
        blank = summarize([fragment], [])
        self.assertEqual(blank['phase_samples'], 0)
        self.assertEqual(sum(x['qualifying_releases'] for x in blank['movements']), 0)
        self.assertEqual(sum(x['observed_tracks'] for x in blank['movements']), 1)

    def test_no_fragments_bridges_outliers_or_merging_labels_for_the_clock_check(self):
        self.assertEqual(exclusion(self.points, 'WE', 2), 'fragmented')
        self.assertEqual(exclusion([None]*9, 'WE', 1), 'provenance')
        self.assertEqual(exclusion(self.points, 'WN', 1), 'geometry')
        for reason, changes in [
                ('session', dict(session='other')), ('classification', dict(label='15')),
                ('skipped', dict(index=9)), ('nonfinite', dict(sdk=float('nan'))),
                ('interval', dict(raw=1002)), ('ratio', dict(sdk=2.5, raw=1003.1)),
                ('speed', dict(x=10))]:
            p = self.points[:]
            p[3] = replace(p[3], **changes)
            self.assertEqual(exclusion(p, 'WE', 1), reason)


class Signals(unittest.TestCase):
    def check(self, expected, change=None, times=(1, 4, 6, 10), window=(2, 8), clock=None):
        polls = [(1000+t, 'test', dict(initialized=True, phases={'2': dict(status='GREEN', received_at=999)}))
                 for t in times]
        if change:
            change(polls)
        self.assertEqual(supported_color(1000, window, 'test', [t for t, _, _ in polls], polls,
                                         2, clock or 'G'*20), expected)

    def test_positive_negative_and_ambiguous(self):
        for name, letter in [('GREEN', 'G'), ('RED', 'R'), ('YELLOW', 'Y')]:
            def uniform(polls):
                for _, _, packet in polls:
                    packet['phases']['2']['status'] = name
            self.check(letter, uniform, clock=letter*20)
        self.check('unbracketed', times=(3, 5, 10))
        self.check('unbracketed', times=(0, 4, 6))
        self.check('ambiguousPoll', times=(1, 1, 8, 9))
        self.check('ambiguousPoll', times=(1, 8, 8, 9))
        self.check('pollGap', times=(0, 11))
        self.check('pollGap', times=(0, 4, 4, 9))
        self.check('boundary', window=None)
        self.check('G', times=(0, 10))
        self.check('gridGap', clock='GGGG?GGGGGGGG')
        self.check('gridConflict', clock='GGGGGGGGRGGGG')

    def test_check_internal_reports_and_both_brackets(self):
        def wrong_session(polls):
            t, _, p = polls[-1]
            polls[-1] = (t, 'different', p)
        self.check('pollSession', wrong_session)
        self.check('uninitialized', lambda p: p[0][2].update(initialized=False))
        self.check('unreported', lambda p: p[1][2]['phases'].clear())
        def short_change(polls):
            polls[2][2]['phases']['2'].update(status='RED', received_at=1005)
            polls[3][2]['phases']['2'].update(received_at=1009)
        self.check('transition', short_change)
        for t in (823, 1005, None, True, float('nan')):
            self.check('timestamp', lambda p: p[1][2]['phases']['2'].update(received_at=t))
        self.check('backward', lambda p: p[1][2]['phases']['2'].update(received_at=998))
