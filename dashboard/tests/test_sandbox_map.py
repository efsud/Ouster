"""Check local timing CSVs directly against sealed bins, independent of UI helpers."""
from datetime import datetime, timedelta
import csv
import io
import json
import subprocess
import unittest
from zoneinfo import ZoneInfo

from dashboard.tests.test_sandbox_study import ROOT, load_chain, path_of

VIEW = ROOT / 'dashboard/static/florida-simulation-sandbox.local.json'
DIRECTIONS = {'Eastbound': 'W', 'Westbound': 'E', 'From north': 'N', 'From south': 'S'}


def measurements(run, arm, j):
    if arm not in run['bins']:
        return {}
    row = run['bins'][arm][j]
    return {
        'entries': row['count'],
        'delay': row['delaySeconds']/row['trips'] if row['trips'] > 1e-6 else None,
        'queue': row['queueMean'],
        'served': row['service'],
        'through': row['moves'][0]['served'],
        'left': row['moves'][1]['served'],
        'right': row['moves'][2]['served'],
        'trips': row['trips'],
        'backlog': row['backlog'],
        'wait': row['outsideS'],
        'green': row['green'],
        'unknown': 300-row['known'],
    }


def check_download(test, chain, mode, name, raw):
    info = chain['freeze']['info']
    sites = [x['name'] for x in info['rows']]
    start = datetime.fromtimestamp(info['start'], ZoneInfo('America/New_York'))
    times = [(start+timedelta(minutes=5*j)).strftime('%H:%M:%S') for j in range(13)]
    output = chain['diagnostic'][mode]
    original = output['rows'][output['refs']['reference']]['run']
    changed = output['rows'][output['refs'][name]]['run']
    records = list(csv.DictReader(io.StringIO(raw)))
    test.assertEqual(len(records), 336)
    keys = set()
    for row in records:
        test.assertEqual(row['source'], 'Offline simulation')
        test.assertEqual(row['time_zone'], 'America/New_York')
        test.assertEqual(row['date'], start.strftime('%Y-%m-%d'))
        test.assertEqual((row['boston_demand'], row['comparison']), (mode, name))
        j = times.index(row['start'])
        test.assertEqual(row['end_exclusive'], times[j+1])
        arm = str(sites.index(row['site']))+DIRECTIONS[row['approach']]
        test.assertNotIn((arm, j), keys)
        keys.add((arm, j))
        a, b = measurements(original, arm, j), measurements(changed, arm, j)
        if arm == '2S':
            test.assertTrue(row['status'].startswith('No modeled'))
            test.assertTrue(all(not x for k, x in row.items() if k.startswith(('before_', 'after_', 'delta_'))))
            continue
        test.assertEqual(len(a), 12)
        test.assertEqual(row['status'] == 'Modeled', a['delay'] is not None and b['delay'] is not None)
        for k in a:
            pair = a[k], b[k]
            delta = None if None in pair else b[k]-a[k]
            for col, expected in [('before_', a[k]), ('after_', b[k]), ('delta_', delta)]:
                txt = row[col+k]
                if expected is None:
                    test.assertEqual(txt, '')
                else:
                    test.assertAlmostEqual(float(txt), expected, delta=1e-8)
    test.assertEqual(len(keys), 336)


@unittest.skipUnless(VIEW.exists() and path_of('diagnostic').exists(), 'Private offline timing view absent')
class TimingView(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.packet = json.loads(VIEW.read_text())
        cls.chain = load_chain('diagnostic')

    def test_csv(self):
        driver = """
        const v=require('./dashboard/static/florida-sandbox-data.js');
        const p=v.verify(require('./dashboard/static/florida-simulation-sandbox.local.json'));
        const rows=[];
        for(const mode of ['timed','flat'])for(const name of Object.keys(p[mode])){
          if(name!=='reference')rows.push([mode,name,v.csv(p,mode,name)]);
        }
        console.log(JSON.stringify(rows));
        """
        results = json.loads(subprocess.check_output(['node','-e',driver], cwd=ROOT))
        self.assertEqual(len(results), 7)
        for mode, name, data in results:
            check_download(self, self.chain, mode, name, data)

    def test_original_clock_and_density(self):
        network = json.loads((ROOT/'data/mgctm/validation-20261124-20261208T200100/nov24-net.json').read_bytes())
        for site, original in zip(self.packet['sites'], network['sites'], strict=True):
            self.assertEqual(site['name'], original['name'])
            self.assertEqual(site['origin'], [original['origin'][x] for x in ['lat','lng']])
            for j, r in enumerate(site['original']):
                for c, label in [('G','green'), ('Y','yellow'), ('R','red'), ('?','unknown')]:
                    self.assertEqual(r[label], sum(n for n, s in original['replay'] if s[j] == c))
        self.assertEqual(len(self.packet['cells']), 217)
        for i, cell in enumerate(self.packet['cells']):
            self.assertEqual(i, cell['id'])
            self.assertGreater(cell['dx'], 0)
            self.assertGreaterEqual(len(cell['coords']), 2)
            for lat, lng in cell['coords']:
                self.assertLess(abs(lat-28.663), .01)
                self.assertLess(abs(lng+81.378), .02)
        for mode in ['timed','flat']:
            scope = self.chain['diagnostic'][mode]
            for name, plan in self.packet[mode].items():
                result = scope['rows'][scope['refs'][name]]
                self.assertEqual(plan['density'], result['run']['density'])
                for k in ['full','train','validation','later']:
                    for f in ['value','qualifies','failures']:
                        self.assertEqual(plan['scores'][k][f], result['changes'][k][f])
