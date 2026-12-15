"""Can one recorded SR-436 phase identify a missing partner's green edges?

Retrospective event markers only. No color assignment, control or CTM updates.
"""
from collections import Counter
from contextlib import closing
import fcntl
from hashlib import sha256
import json
import os
import sqlite3

from sr436_phase_evidence import (ARCHIVE, AUDIT, NOV, ROOT, TRAIN_END, check,
                                 cycles, write_result)
from sr436_phase_outages import GUARD, PAIR, circular_events, transitions


EDGES = ('RG', 'GY')
MIN_CYCLES = 3
LENGTH = 3600
CROSS = (4, 8)
STATIC = ROOT/'dashboard/static'
PAGE = STATIC/'florida-simulation-phase-study.local.json'
OUT = STATIC/'florida-simulation-phase-edges.local.json'
REPORT = AUDIT/'nov-edges.json'


def train_rule(early, target, event):
    """Test the directed implication at all visible source events, even skips."""
    source = 8-target
    src, dst = early[source], early[target]
    check(len(src) == len(dst) and target in PAIR and event in EDGES, 'Invalid training data')
    edges = transitions(src, event)
    known = [t for t in edges if '?' not in dst[t-1:t+1]]
    same = {t for t in known if dst[t-1:t+1] == event}
    support = complete = 0
    for a, b in cycles(early):
        if all(circular_events(early[p][a:b]) for p in PAIR):
            complete += 1
            support += any(a <= t < b for t in same)
    conflicts = len(known)-len(same)
    return dict(source=source, target=target, event=event, joint=complete,
                support=support, exact=len(same), conflicts=conflicts,
                unknown=len(edges)-len(known),
                eligible=support >= MIN_CYCLES and not conflicts)


def propose(rule, partner, side):
    """Only the other phase and the two cross-street channels enter here."""
    check(len(side) == 2 and all(len(v) == len(partner) for v in side), 'Invalid cross channels')
    event = rule['event']
    markers = []
    for t in transitions(partner, event):
        green = t - (event == 'GY')
        side_colors = [s[green] for s in side]
        veto = any(c in 'GY' for c in side_colors)
        reason = ('conflict' if rule['conflicts'] else 'sparse' if not rule['eligible']
                  else 'opposed' if veto else 'marked')
        markers.append(dict(t=t, outcome=reason, veto=veto, sideUnknown='?' in side_colors))
    return markers


def blinded(clock, target, event, cutoff=TRAIN_END):
    """Discard the guard and withhold all later target observations."""
    check(cutoff > GUARD, 'Invalid cutoff')
    early = {p:clock[p][:cutoff-GUARD] for p in PAIR}
    rule = train_rule(early, target, event)
    return rule, propose(rule, clock[rule['source']][cutoff:], [clock[p][cutoff:] for p in CROSS])


def evaluate(markers, truth, event):
    """No time tolerance or nearest-neighbor assignment. Count unknowns apart."""
    real = set(transitions(truth, event))
    by_t = {m['t']:m for m in markers}
    check(len(by_t) == len(markers) and all(0 < t < len(truth) for t in by_t),
          'Invalid marker ordering or time')
    rows = []
    for t in sorted(set(by_t) | real):
        observed = truth[t-1:t+1]
        result = 'unknown' if '?' in observed else 'exact' if t in real else 'different'
        rows.append(dict(by_t.get(t, dict(t=t, outcome='noSource')), result=result,
                         observed=observed))
    return rows


def metrics(rows):
    counts = Counter(observed=0, markers=0, exact=0, false=0, unknown=0,
                     missed=0, vetoed=0, sideUnknown=0, blindExact=0,
                     blindFalse=0, blindUnknown=0)
    for m in rows:
        outcome, result = m['outcome'], m['result']
        true = result == 'exact'
        counts['observed'] += true
        if outcome != 'noSource':
            counts[{'unknown':'blindUnknown','exact':'blindExact','different':'blindFalse'}[result]] += 1
        counts['vetoed'] += outcome == 'opposed'
        if outcome == 'marked':
            counts['markers'] += 1
            counts['sideUnknown'] += m['sideUnknown']
            counts[{'unknown':'unknown','exact':'exact','different':'false'}[result]] += 1
        else:
            counts['missed'] += true
    check(counts['exact']+counts['false']+counts['unknown'] == counts['markers']
          and counts['exact']+counts['missed'] == counts['observed'], 'Event balance failed')
    return dict(counts)


def site_result(site):
    through = {arm:site['approaches'][arm]['phases'][0] for arm in 'EWNS'}
    check(through == dict(E=2, W=6, N=8, S=4), 'Movement mapping changed')
    clock = {p:''.join(state[p-1]*n for n,state in site['replay']) for p in PAIR+CROSS}
    check(all(len(x) == LENGTH and set(x) <= set('RGY?') for x in clock.values()), 'Invalid clock')
    rows = {}
    for p in PAIR:
        rows[str(p)] = {}
        for event in EDGES:
            rule, guesses = blinded(clock, p, event)
            hidden = clock[p][TRAIN_END:]
            data = evaluate(guesses, hidden, event)
            rows[str(p)][event] = dict(rule=rule, events=data, scores=metrics(data))
    return dict(name=site['name'], phases=rows)


def metadata(source):
    """Check which phase fields were actually retained on this recording."""
    top, sub = set(), set()
    count = 0
    with closing(sqlite3.connect((NOV/'raw.sqlite3').resolve().as_uri()+'?mode=ro',uri=True)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('BEGIN')
        for site in source['network']['sites']:
            seen = 0
            for payload, in db.execute(
                    'SELECT payload FROM phase_samples WHERE site=? AND received BETWEEN ? AND ?',
                    (site['id'], source['start']-10, source['end']+10)):
                raw = json.loads(payload)
                top.update(raw)
                for entry in raw.get('phases',{}).values():
                    sub.update(entry)
                seen += 1
            check(seen == site['polls'], 'Unexpected number of phase reports')
            count += seen
    check(top == {'phases','initialized'} and sub == {'received_at','status'},
          'Inspect new fields for plan or controller identifiers')
    return dict(polls=count, packetKeys=sorted(top), channelKeys=sorted(sub))


def build():
    raw = (ARCHIVE/'nov24-ctm.json').read_bytes()
    ref = json.loads((AUDIT/'nov-signals.json').read_bytes())
    check(sha256(raw).hexdigest() == ref['recordHash'], 'Changed November input')
    source = json.loads(raw)
    check(source['start'] == ref['start'] and source['end']-source['start'] == LENGTH, 'Wrong hour')
    sites = [site_result(s) for s in source['network']['sites']]
    check(len(sites) == 7 and [s['name'] for s in sites] == [s['name'] for s in ref['sites']],
          'Site inventory mismatch')
    summary = {event:metrics([r for s in sites for p in s['phases'].values()
                              for r in p[event]['events']]) for event in EDGES}
    return dict(version=1, start=source['start'], recordHash=ref['recordHash'], guard=GUARD,
                trainEnd=TRAIN_END, minimum=MIN_CYCLES, sites=sites, summary=summary,
                metadata=metadata(source))


def dashboard(report):
    period = json.loads(PAGE.read_bytes())['periods']['nov']
    raw = (ARCHIVE/'nov24-ctm.json').read_bytes()
    check(report['recordHash'] == sha256(raw).hexdigest() and report['start'] == period['start'],
          'Mismatched dashboard inputs')
    source = json.loads(raw)['network']['sites']
    for item, site, ref in zip(report['sites'], source, period['evidence'], strict=True):
        check(ref['prior'] == site['replay'] and site['name'] == item['name'], 'Wrong site clock')
    return {k:v for k,v in report.items() if k not in ('recordHash','metadata')}


def main():
    os.umask(0o077)
    with (AUDIT/'work.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        result = build()
        page = dashboard(result)
        if REPORT.exists():
            check(json.loads(REPORT.read_bytes()) == result, 'Previous study differs')
        else:
            write_result(result, REPORT)
        write_result(page, OUT)
        print(result['metadata'], result['summary'])
        for site in result['sites']:
            for p, events in site['phases'].items():
                row = events['GY']
                print(site['name'], p, row['rule'], row['scores'])


if __name__ == '__main__':
    main()
