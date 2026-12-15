"""A repeated, time-located receipt is already decoded after its timestamp."""
import json
import unittest
from itertools import product

from scripts.build_florida_simulation import phase_clock
from scripts.sr436_right_evidence import repeated


def poll(t, phase, color, change):
    return (t, 'synthetic', {'initialized': True, 'phases': {
        str(phase): {'status': color, 'received_at': change}}})


def original(rows, start):
    return phase_clock([(t, s, json.dumps(p)) for t, s, p in rows], start, 20)


class ReceiptIdentity(unittest.TestCase):
    def test_repeat_cannot_recover_new_ticks(self):
        cases = 0
        transitions = [('RED','GREEN'), ('GREEN','YELLOW'), ('YELLOW','RED')]
        for phase, (prev, color), origin, lead, width in product(
                range(1, 9), transitions, [0, .125, .875], [.125, .5, 1., 1.125], [2, 4, 8]):
            # Leading poll is invalid at its label. The confirmation repeats
            # the same channel timestamp, within ten seconds of the first poll.
            stamp, end = 5+lead, 5+width
            rows = [poll(3, phase, prev, 2), poll(5, phase, color, stamp),
                    poll(end, phase, color, stamp)]
            clock = original(rows, origin)[phase]
            for j, state in enumerate(clock):
                if 5 <= origin+j < end:
                    self.assertEqual(state, '?' if origin+j < stamp else color[0])
            self.assertEqual(repeated(rows, phase, origin, end, clock), 'noNewTicks')
            cases += 1
        self.assertEqual(cases, 864)

    def test_hidden_or_stale_confirmation_is_not_a_repeat(self):
        rows = [poll(3, 2, 'RED', 2), poll(5, 2, 'GREEN', 5.5)]
        for last in [(10, 'synthetic', {'initialized': True, 'phases': {}}),
                     poll(10, 2, 'RED', -180), poll(20, 2, 'GREEN', 5.5)]:
            changed = rows+[last]
            clock = original(changed, 0)[2]
            self.assertEqual(clock[5:10], '?????')
            self.assertIsInstance(repeated(changed, 2, 0, last[0], clock), str)
