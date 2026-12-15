"""Check exported numbers independently of the JS scoring and the browser download."""
import csv
from datetime import datetime
import io
import json
from pathlib import Path
from statistics import mean
import unittest

ROOT = Path(__file__).resolve().parents[2]
REPORT = ROOT/'dashboard/static/florida-simulation-accuracy.local.json'


@unittest.skipUnless(REPORT.exists(), 'requires the local accuracy study')
class AccuracyExport(unittest.TestCase):
    def test_each_exported_score_matches_the_visible_comparison(self):
        data=json.loads(REPORT.read_bytes())
        rows=list(csv.DictReader(io.StringIO(data['csv'])))
        self.assertEqual(len(rows),1008)
        self.assertEqual(len({(r['role'],r['start_unix'],r['site'],r['direction'],r['metric']) for r in rows}),1008)
        for r in rows:
            self.assertAlmostEqual(datetime.fromisoformat(r['start_ny']).timestamp(),float(r['start_unix']),places=5)
            self.assertAlmostEqual(datetime.fromisoformat(r['end_ny']).timestamp()-float(r['start_unix']),300,places=5)
            for col in ('baseline','trial'):
                if r['excluded_because'] or not r[col]:
                    self.assertFalse(r[col+'_error'])
                else:
                    self.assertAlmostEqual(float(r[col+'_error']),float(r[col])-float(r['observed']))
        for role in {r['role'] for r in rows}:
            period=data['rejected'] if role=='valid_rejected' else data['periods'][role]
            for metric,direction,key in [('count','Eastbound','eb'), ('count','Westbound','wb'), ('delay',None,'delay')]:
                eligible=[r for r in rows if r['role']==role and r['metric']==metric
                          and (not direction or r['direction']==direction) and not r['excluded_because']]
                score=period['scores'][key]
                self.assertEqual(len(eligible),score['n'])
                for col,label in [('baseline','base'),('trial','candidate')]:
                    if col=='trial' and not data['advanced'] and role!='valid_rejected':
                        self.assertTrue(all(not r[col] for r in eligible))
                    elif eligible:
                        mae=mean(abs(float(r[col])-float(r['observed'])) for r in eligible)
                        self.assertAlmostEqual(mae,score[label])
