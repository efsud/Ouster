import json
import unittest

from scripts.build_florida_simulation import phase_clock, lane_groups, template


def poll(stamp, session, color, changed):
    return (stamp, session, json.dumps({"initialized": True, "phases": {
        "2": {"status": color, "received_at": changed}}}))


class SimulationInputsTest(unittest.TestCase):
    def test_poll_clock_censors_gaps_and_session_changes(self):
        rows = [poll(0, "a", "RED", 0), poll(4, "a", "GREEN", 2),
                poll(7, "b", "GREEN", 7), poll(20, "b", "GREEN", 7),
                poll(24, "b", "GREEN", 7)]
        states = phase_clock(rows, 0, 25)
        self.assertEqual(states[2], "RRGG" + "?"*16 + "GGGG?")
        self.assertEqual(states[1], "?"*25)

    def test_geometry_uses_only_explicit_directional_pockets(self):
        way = {"oneway": True, "turn:lanes": "left|none|through;right"}
        self.assertEqual(lane_groups(way, {"directionalLanes": 3})[0], {"left":1,"shared":2})
        self.assertEqual(lane_groups({"lanes":"4","oneway":False})[0], {"shared":1})

    def test_cycle_requires_recorded_transitions(self):
        with self.assertRaisesRegex(ValueError, "complete"):
            template({i:"?"*3600 for i in range(1,9)}, 2)
