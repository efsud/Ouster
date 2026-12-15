"""Signal evidence for the Plaza phase 2 and 6 endings on November 24.

Read the one saved phase stream only. Do not modify the archived decoder,
change the interpreted indications or read any trajectory measurements.
"""
from collections import Counter
from contextlib import closing
import fcntl
from hashlib import sha256
import json
from math import ceil, isfinite
import os
from pathlib import Path
import sqlite3

from sr436_phase_gaps import (ARCHIVE, AUDIT, FRESH, MAX_POLL, NEXT, NOV,
                              PHASES, ROOT, check, decode, readings)

FOLDER = ROOT / 'data/mgctm/ctm-followup-20261214'
TARGET = FOLDER / 'nov-plaza-phase-support.json'
RECORD = ARCHIVE / 'nov24-ctm.json'
SIGNALS = AUDIT / 'nov-signals.json'
GAPS = AUDIT / 'nov-gaps.json'
RECEIPTS = AUDIT / 'nov-receipt-order.json'
PAIR = (2, 6)
OTHERS = tuple(p for p in PHASES if p not in PAIR)
SPLIT = 1800


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def load(path):
    return json.loads(path.read_bytes())


def matches(a, b):
    return (a.color, a.updated) == (b.color, b.updated)


def ordered(samples):
    for j, row in enumerate(samples):
        check(row.initialized and row.color in NEXT and isfinite(row.updated), 'Incomplete channel')
        if not j:
            continue
        prev = samples[j-1]
        check(row.stamp > prev.stamp and row.session == prev.session, 'Different poll order')
        if not matches(prev, row):
            check(row.updated > prev.updated, 'Out-of-order update')
            check(row.color in (prev.color, NEXT[prev.color]), 'Skipped color')


def changes(samples):
    """Index true color changes. Same-color refreshes do not start a new green."""
    return [i for i in range(1, len(samples)) if samples[i].color != samples[i-1].color]


def endings(samples, start):
    ordered(samples)
    sequence = [0, *changes(samples)]
    result = []
    for j in range(1, len(sequence)-1):
        first, y, r = sequence[j-1:j+2]
        if samples[y].color != 'Y':
            continue
        check(samples[first].color == 'G' and samples[r].color == 'R', 'Unexpected yellow bounds')
        before, yellow, red = samples[y-1], samples[y], samples[r]
        # A same-color refresh resets the freshness guard even if the true
        # reported green start was earlier. Both need separate timestamps.
        last = y-1
        while last > first and matches(before, samples[last-1]):
            last -= 1
        result.append(dict(onset=samples[first].updated-start if first else None,
                           lastGreen=before.updated-start, firstPoll=last, y=y, r=r,
                           yellow=yellow.updated-start, red=red.updated-start,
                           yellowLead=yellow.updated-yellow.stamp, redLead=red.updated-red.stamp,
                           beforeExpired=before.invalid == 'expired',
                           firstGreenSeen=first > 0))
    return result


def together(p2, p6):
    """Require the two channels' own event stamps on BOTH changes."""
    return p2['yellow'] == p6['yellow'] and p2['red'] == p6['red']


def window(a, b, polls, channels, colors, start, length):
    """Look backward from a recorded joint red. This is not a forecast."""
    check(together(a, b), 'Different transitions')
    check(a['y'] == b['y'] and a['r'] == b['r'], 'Different poll ordering')
    y, r = ceil(a['yellow']), ceil(a['red'])
    lo = r-length
    check(0 <= lo < y < r < len(colors), 'Truncated or unordered transition')
    block = colors[lo:r]
    expected = 'G'*(y-lo)+'Y'*(r-y)
    result = dict(first=lo, yellow=y, end=r, known={}, missing={}, inconsistent={},
                  greenStartsSame=(a['onset'] == b['onset']) if None not in (a['onset'], b['onset']) else None,
                  otherActive=0, otherRed=0, otherUnresolved=0)
    for p in PAIR:
        actual = ''.join(s[p-1] for s in block)
        result['known'][str(p)] = length-actual.count('?')
        result['missing'][str(p)] = {c: sum(x == '?' and e == c for x, e in zip(actual, expected))
                                     for c in ('G', 'Y')}
        result['inconsistent'][str(p)] = sum(x != '?' and x != e for x, e in zip(actual, expected))
    for states in block:
        rest = [states[k-1] for k in OTHERS]
        if any(c in 'GY' for c in rest):
            result['otherActive'] += 1
        elif all(c == 'R' for c in rest):
            result['otherRed'] += 1
        else:
            result['otherUnresolved'] += 1
    # Inspect the underlying polls too. Include the last
    # snapshot before the window and both recorded ends of yellow.
    left = max(i for i, row in enumerate(polls) if row[0]-start <= lo)
    last = a['r']
    check(left < a['y'] < last, 'No prior poll before yellow')
    joint = range(left, last+1)
    result['maxSpacing'] = max(polls[i][0]-polls[i-1][0] for i in range(left+1, last+1))
    result['cachedOthersRed'] = all(channels[k][i].color == 'R' for i in joint for k in OTHERS)
    result['greenRepeats'] = all(matches(channels[k][i], channels[k][a['y']-1])
                                 for i in range(left, a['y']) for k in PAIR)
    result['eventOrder'] = all(
        i+1 < len(polls) and polls[i-1][0] < channels[k][i].updated < polls[i+1][0]
        for i in (a['y'], last) for k in PAIR)
    result['knownPair'] = all(v == length for v in result['known'].values())
    result['verifiedOtherChannels'] = result['otherRed'] == length
    result['compatible'] = (result['maxSpacing'] <= MAX_POLL and result['greenRepeats']
                            and result['eventOrder'] and result['cachedOthersRed']
                            and result['otherActive'] == 0 and not any(result['inconsistent'].values()))
    return result


def summary(events, early):
    chosen = [e for e in events if (e['yellow'] < SPLIT) == early]
    both = [e for e in chosen if e['paired']]
    complete = [e['tail'] for e in both if e['tail']['knownPair']]
    ambiguous = [e['tail'] for e in both if not e['tail']['knownPair']]
    return dict(p2=sum('2' in e for e in chosen), p6=sum('6' in e for e in chosen),
                paired=len(both), simultaneousStarts=sum(e['tail']['greenStartsSame'] is True for e in both),
                comparableStarts=sum(e['tail']['greenStartsSame'] is not None for e in both),
                reported=len(complete), partlyMissing=len(ambiguous),
                allOtherRed=sum(t['otherRed'] == t['end']-t['first'] for t in complete),
                disagreements=sum(sum(t['inconsistent'].values()) for t in complete),
                compatibleMissing=sum(t['compatible'] for t in ambiguous))


def missing_summary(events):
    """Which through-phase seconds lack a label near these shared endings?

    The split by G and Y describes a conditional continuity assumption.
    Missing states remain unverified regardless of the neighboring color.
    """
    cases = [e['tail'] for e in events if e['paired'] and not e['tail']['knownPair']]
    check(all(x['end'] <= y['first'] for x, y in zip(cases, cases[1:])), 'Overlapping windows')
    compatible = [q for q in cases if q['compatible']]
    return dict(count=len(cases), compatible=len(compatible),
                fullySupported=sum(q['verifiedOtherChannels'] for q in compatible),
                conditional={p: {c: sum(t['missing'][p][c] for t in compatible)
                                 for c in ('G', 'Y')} for p in ('2', '6')})


def investigate(polls, start, replay, gaps, receipt):
    check(len(polls) >= 2 and len({s for _, s, _ in polls}) == 1, 'Expected one continuous session')
    channels = {p: list(readings(polls, p)) for p in PHASES}
    colors = [state for n, state in replay for _ in range(n)]
    check(len(colors) == 3600, 'Not one hour')
    for p, samples in channels.items():
        ordered(samples)
        strict, _, reasons, _ = decode(polls, p, start, len(colors))
        check(strict == ''.join(s[p-1] for s in colors), 'Different Plaza clock')
        expected = Counter(code for code in reasons if code)
        check(dict(expected) == gaps[str(p)]['hour']['residual'], 'Gap reasons changed')
    gap = max(gaps['2']['gaps'], key=lambda g: g['b']-g['a'])
    lo, hi = gap['a'], gap['b']
    check((lo, hi) == (1630, 1661), 'Different longest gap')
    all_events = {k: endings(channels[k], start) for k in PAIR}
    # Use the union of the actual recorded endings. Do not pair by cycle,
    # proximity or the identity of a preceding green.
    events = []
    for x in all_events[2]:
        events.append({'2': x, 'yellow': x['yellow'], 'paired': False})
    for x in all_events[6]:
        same = [row for row in events if '2' in row and together(row['2'], x)]
        if not same:
            events.append({'6': x, 'yellow': x['yellow'], 'paired': False})
            continue
        check(len(same) == 1 and '6' not in same[0], 'Duplicate shared ending')
        record = same[0]
        record.update({'6': x, 'paired': True, 'tail': window(record['2'], x, polls, channels,
                                                             colors, start, hi-lo)})
    events.sort(key=lambda e: e['yellow'])
    targets = [e for e in events if e['paired'] and e['tail']['first'] == lo]
    check(len(targets) == 1, 'Unexpected number of target transitions')
    target = targets[0]
    a, b = target['2'], target['6']
    left = min(a['firstPoll'], b['firstPoll'])
    right = a['r']
    through = {}
    for p in PHASES:
        samples = channels[p]
        row = samples[a['y']-1]
        through[str(p)] = dict(
            color=row.color, lastReceipt=row.updated-start, lastAge=row.stamp-row.updated,
            freshAtLastPoll=not row.invalid,
            status=Counter(s[p-1] for s in colors[lo:hi]),
            firstExpiredPoll=next((s.stamp-start for s in samples[left:right+1]
                                   if s.invalid == 'expired' and s.updated == row.updated), None))
    for p in PAIR:
        registered = next(v for v in receipt[str(p)]['events'] if lo <= v['offset'] < hi)
        check(registered['color'] == 'Y' and registered['beforeNextLoop']
              and registered['initialized'] and registered['next'] == 'successor'
              and abs(registered['offset']+registered['lead']-a['yellow']) < 2e-6,
              'Receipt order changed')
    info = dict(first=lo, end=hi, channels=through, yPoll=polls[a['y']][0]-start,
                redPoll=polls[right][0]-start, lastCachedPoll=polls[a['y']-1][0]-start,
                maxSpacing=max(polls[i][0]-polls[i-1][0] for i in range(left+1, right+1)),
                polls=right-left+1, expiredAfter=FRESH, before=colors[lo-1], after=colors[hi],
                whollyUnknown=sum(s == '?'*8 for s in colors[lo:hi]),
                reasons={str(k): next(g['reasons'] for g in gaps[str(k)]['gaps'] if g['b'] == hi) for k in PAIR})
    return dict(version=1, start=start, polls=len(polls), split=SPLIT, focus=info, events=events,
                early=summary(events, True), later=summary(events, False), missing=missing_summary(events))


def build():
    site = load(RECORD)['network']['sites'][4]
    reference, gaps, receipts = [load(p) for p in (SIGNALS, GAPS, RECEIPTS)]
    start = reference['start']
    check(start == receipts['start'] == gaps['start'], 'Different archived hour')
    check(digest(RECORD) == reference['recordHash'] == gaps['recordHash'], 'Different snapshot')
    check(all(a['sites'][4]['name'] == site['name'] == 'Plaza Entrance' for a in
              (reference, gaps, receipts)), 'Different intersection')
    with closing(sqlite3.connect((NOV/'raw.sqlite3').resolve().as_uri()+'?mode=ro', uri=True)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('BEGIN')
        rows = [(t, s, json.loads(packet)) for t, s, packet in db.execute(
            'SELECT received,session,payload FROM phase_samples WHERE site=? '
            'AND received BETWEEN ? AND ? ORDER BY received', (site['id'], start-10, start+3610))]
    check(len(rows) == reference['sites'][4]['polls'] == site['polls']
          and site['sessions'] == 1, 'Different count or session')
    return investigate(rows, start, reference['sites'][4]['replay'], gaps['sites'][4]['phases'],
                       receipts['sites'][4]['phases'])


def main():
    os.umask(0o077)
    with (FOLDER/'work.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        files = [RECORD, SIGNALS, GAPS, RECEIPTS, Path(__file__),
                 ROOT/'scripts/sr436_phase_gaps.py', ROOT/'scripts/sr436_phase_evidence.py']
        sources = {str(p.relative_to(ROOT)): digest(p) for p in files}
        result = dict(build(), source=sources)
        check(all(digest(ROOT/k) == v for k, v in sources.items()), 'Source changed')
        if TARGET.exists():
            check(load(TARGET) == result, 'Saved result differs')
        else:
            temp = TARGET.with_suffix('.part')
            with temp.open('x') as f:
                json.dump(result, f, allow_nan=False, separators=(',', ':'))
            temp.rename(TARGET)
        print('Verified Plaza phase summaries', result['early'], result['later'])


if __name__ == '__main__':
    main()
