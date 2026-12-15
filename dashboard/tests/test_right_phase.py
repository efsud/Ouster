"""Synthetic tests for the frozen right-turn and signal checks."""
from dataclasses import replace
import unittest

from scripts.sr436_movement_timing import Observation
from scripts.sr436_right_evidence import (
    green_allowed, measure, phase_support, repeated, speeds, stop_span, summary,
)


def points(arm='W', dist=(35, 29, 25, 20, 16, 9)):
    vec = {'W': (-1, 0), 'E': (1, 0), 'N': (0, 1), 'S': (0, -1)}[arm]
    return [Observation('s', j, '2', j*.5, 20+j*.5, 20+j*.5, x*vec[0], x*vec[1])
            for j, x in enumerate(dist)]


def poll(t, color, changed, session='s', ready=True):
    return t, session, dict(initialized=ready, phases={'2': dict(status=color, received_at=changed)})


class RightEvidence(unittest.TestCase):
    def test_projection_and_windows(self):
        for arm in 'WENS':
            pts = points(arm)
            span = stop_span(pts, arm)
            self.assertEqual(span, (1, 4, 13) if arm in 'WE' else (2, 4, 9))
            self.assertEqual(speeds(pts, span)[0], 13/1.5 if arm in 'WE' else 9)
        self.assertEqual(stop_span(points(dist=[26, 28, 19, 16]), 'W'), 'nonForward')
        self.assertEqual(stop_span(points(dist=[25, 22, 8, 14, 12]), 'W'), 'shortRun')
        self.assertEqual(stop_span(points(dist=[25, 23, 21]), 'W'), 'shortProgress')

    def test_stable_color_and_time(self):
        pts = points()
        for color, expected in [('GREEN', 0), ('RED', 'phase_R'), ('YELLOW', 'phase_Y')]:
            polls = [poll(t, color, 10) for t in (17, 22, 26)]
            value = measure(pts, 'W', 2, 0, 0, polls, [17, 22, 26], color[0]*3600)
            self.assertEqual(value[0] if isinstance(value, tuple) else value, expected)
        self.assertEqual(measure(pts, 'W', 2, 0, 1, [], [], 'G'*3600), 'boundary')
        pts[4] = replace(pts[4], raw=23.0)
        self.assertEqual(speeds(pts, (1, 4, 13)), 'speedConflict')

    def test_later_cannot_change_cap(self):
        rows = [(i//3, [i+4]*3) for i in range(5)]
        self.assertEqual(summary(rows, {}, 20, True)['cap'], 7.4)
        self.assertIsNone(summary(rows, {}, 20, False)['cap'])
        self.assertIsNone(summary(rows[:4], {}, 20, True)['cap'])
        self.assertIsNone(summary([(0, v) for _, v in rows], {}, 20, True)['cap'])
        self.assertEqual(summary(rows, {}, 7, True)['cap'], 7)

    def setUp(self):
        self.polls = [poll(5, 'GREEN', 1), poll(9, 'YELLOW', 10.1), poll(14, 'YELLOW', 10.1)]
        self.clock = 'G'*5+'?'*9+'Y'*3586

    def test_no_backdated_color_or_guess(self):
        self.assertEqual(repeated(self.polls, 2, 0, 12, self.clock), {11:'Y', 12:'Y', 13:'Y'})
        self.assertEqual(repeated(self.polls, 2, 0, 10, self.clock), 'order')
        self.assertEqual(repeated(self.polls, 2, 0, 12, 'G'*3600), 'conflict')
        self.assertEqual(repeated(self.polls, 2, -1790, 12, self.clock), 'boundary')
        for bad in [poll(14,'RED',11), poll(14,'YELLOW',11), poll(14,'YELLOW',10.1,'x'),
                    poll(14,'YELLOW',10.1,ready=False), poll(16,'YELLOW',10.1)]:
            self.assertIsInstance(repeated(self.polls[:2]+[bad], 2, 0, 12, self.clock), str)

    def test_active_combination_must_be_earlier(self):
        grid = {p:'R'*3600 for p in range(1,9)}
        active = [2, 4, 6, 8]
        self.assertTrue(green_allowed(100, 2, active, grid, {'GRRR': 10}, 95))
        for seen in [{}, {'GRRR': 96}, {'GRRR': 1800}]:
            self.assertFalse(green_allowed(100, 2, active, grid, seen, 95))
        grid[4] = '?'*3600
        self.assertFalse(green_allowed(100, 2, active, grid, {'GRRR': 10}, 95))

    def test_coverage_and_exclusions(self):
        grid = {p:'R'*3600 for p in range(1,9)}
        grid[2] = self.clock
        original = dict(grid)
        result = phase_support(0, self.polls, [5, 9, 14], {}, grid)
        self.assertEqual(result[2]['bins'][0]['yellow'], 3)
        self.assertEqual(result[2]['bins'][0]['remaining'], 6)
        self.assertEqual(grid, original)
        self.assertEqual(result[2]['ticks'], [(11,'Y'), (12,'Y'), (13,'Y')])
