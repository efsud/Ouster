"""Strict time coincidence on complete local movements. No identity or phase inference."""
from bisect import bisect_left, bisect_right
from dataclasses import dataclass
from math import ceil, floor, hypot, isfinite

from dashboard.movements import classify

MOTORS = frozenset('123456789') | {'15'}
COLORS = {'RED': 'R', 'YELLOW': 'Y', 'GREEN': 'G'}


@dataclass(frozen=True, slots=True)
class Observation:
    session: str
    index: int
    label: str
    sdk: float       # Elapsed seconds in the SDK time domain only
    raw: float       # Original receipt time
    processed: float
    x: float
    y: float


def exclusion(points, movement, fragments):
    """One reason per classified fragment. Never replace source eligibility."""
    if fragments != 1:
        return 'fragmented'
    if len(points) < 8 or any(p is None for p in points):
        return 'provenance'
    first = points[0]
    if not first.session or any(p.session != first.session for p in points):
        return 'session'
    if first.label not in MOTORS or any(p.label != first.label for p in points):
        return 'classification'
    if any(b.index != a.index+1 for a, b in zip(points, points[1:])):
        return 'skipped'
    if not all(isfinite(x) for p in points for x in (p.sdk, p.raw, p.processed, p.x, p.y)):
        return 'nonfinite'
    for a, b in zip(points, points[1:]):
        ds = b.sdk-a.sdk
        steps = (b.raw-a.raw, b.processed-a.processed)
        if not all(0 < dt <= 1.5 for dt in (ds, *steps)):
            return 'interval'
        if any(not .5 <= ds/dt <= 2 for dt in steps):
            return 'ratio'
        distance = hypot(b.x-a.x, b.y-a.y)
        if any(distance > 45*dt for dt in (ds, *steps)):
            return 'speed'
    for basis in ('processed', 'raw'):
        data = [(getattr(p, basis), p.x, p.y) for p in points]
        if classify(data).get('movement') != movement:
            return 'geometry'
    return None


def departure(points, entry, basis):
    """Final stop marker and subsequent movement pair, independent of colors."""
    times = [getattr(p, basis) for p in points]
    stopped = last = None
    for j in range(entry):
        a, b = points[j:j+2]
        dt = times[j+1]-times[j]
        if not 0 < dt <= 3:
            stopped = None
            continue
        speed = hypot(b.x-a.x, b.y-a.y)/dt
        if speed <= .5:
            if stopped is None:
                stopped = j
        elif speed >= 2:
            if (stopped is not None and times[j]-times[stopped] >= 2 and
                    8 <= hypot(a.x, a.y) <= 70 and 0 <= times[entry]-times[j+1] <= 20):
                last = stopped, j, j+1
            stopped = None
    return last


def pairs(points):
    """Run after exclusion. Return observed endpoints or a reason, never a point estimate."""
    entry = next((j for j, p in enumerate(points) if hypot(p.x, p.y) <= 25), None)
    if not entry:
        return {'entry': 'noEntryPair', 'departure': 'noEntryPair'}
    old, new = (departure(points, entry, clock) for clock in ('raw', 'processed'))
    step = 'clockDisagreement' if old != new else 'noStop' if old is None else old[1:]
    return {'entry': (entry-1, entry), 'departure': step}


def bounds(points, step, start, length=3600):
    stamps = [getattr(points[j], c)-start for j in step for c in ('raw', 'processed')]
    lo, hi = floor(min(stamps))-1, ceil(max(stamps))+1
    return (lo, hi) if 0 <= lo < hi < length else None


def supported_color(start, limits, session, times, polls, phase, clock):
    """Evaluate one channel against all bracketing samples and the original CTM grid.

    Polls are parsed triples of absolute time, session and receipt-state dictionary.
    'times' is a sorted index of poll times for the current site in the same order.
    """
    if limits is None:
        return 'boundary'
    lo, hi = limits
    if not session or not 0 <= lo < hi < len(clock) or len(times) != len(polls):
        raise ValueError('Missing event or clock context')
    left = bisect_right(times, start+lo)-1
    right = bisect_left(times, start+hi)
    if left < 0 or right >= len(times):
        return 'unbracketed'
    if ((left and times[left-1] == times[left]) or
            (right+1 < len(times) and times[right] == times[right+1])):
        return 'ambiguousPoll'
    stamps = times[left:right+1]
    if any(not 0 < b-a <= 10 for a, b in zip(stamps, stamps[1:])):
        return 'pollGap'
    values = set()
    previous = None
    for expected, (stamp, identity, packet) in zip(stamps, polls[left:right+1], strict=True):
        if expected != stamp:
            raise ValueError('Poll index changed')
        if identity != session:
            return 'pollSession'
        if packet.get('initialized') is not True:
            return 'uninitialized'
        data = packet.get('phases', {}).get(str(phase), {})
        color = COLORS.get(data.get('status'))
        changed = data.get('received_at')
        if color is None:
            return 'unreported'
        if type(changed) not in (float, int) or not isfinite(changed) or not 0 <= stamp-changed <= 180:
            return 'timestamp'
        if previous is not None and changed < previous:
            return 'backward'
        values.add(color)
        previous = changed
    if len(values) != 1:
        return 'transition'
    if '?' in clock[lo:hi+1]:
        return 'gridGap'
    if set(clock[lo:hi+1]) != values:
        return 'gridConflict'
    return values.pop()
