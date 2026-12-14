"""Publish aggregate study results without re-running the held-out replay."""
import csv
import json
import math
import os
from datetime import datetime
from pathlib import Path
from tempfile import NamedTemporaryFile
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT/'data/mgctm/accuracy-20261213'
BASE = ROOT/'data/mgctm/validation-20261124-20261208T200100'
PUBLIC = ROOT/'dashboard/static'
ZONE = ZoneInfo('America/New_York')


def load(name):
    return json.loads((DATA/name).read_bytes())


def fdot(geometry):
    def features(layer):
        return load(layer+'_TDA.geojson')['features']
    def selected(layer):
        return [f['properties'] for f in features(layer) if f['properties'].get('ROADWAY') == '77080000']
    signals = sorted(features('Traffic_Signal_Locations'), key=lambda f:f['properties']['BEGPT'])
    assert len(signals)==len(geometry)==7
    matches = []
    for signal, site in zip(signals, geometry):
        lon,lat = signal['geometry']['coordinates']
        p = signal['properties']
        assert p['RDWYID']=='77080000'
        distance = math.hypot((site['origin']['lat']-lat)*111320,
                              (site['origin']['lng']-lon)*111320*math.cos(math.radians(lat)))
        assert distance < 40, 'Signal and SDK origin need manual review'
        post = p['BEGPT']
        speed = {f['SPEED'] for f in selected('Maximum_Speed_Limit') if f['BEGIN_POST']<=post<f['END_POST']}
        assert len(speed)==1
        approaches = {}
        for arm, side, sign in [('W','R',-1),('E','L',1)]:
            gate = post + sign*70/1609.344
            lanes = [f['LANE_CNT'] for f in selected('Number_of_Lanes')
                     if f['ROAD_SIDE']==side and f['BEGIN_POST']<=gate<f['END_POST']]
            approaches[arm] = lanes[0] if len(lanes)==1 else None
        matches.append(dict(name=site['name'],fdot=p['SDESTRET'],signal=p['SIGNALID'],distance=round(distance,1),
                            mph=next(iter(speed)),lanes=approaches))
    return dict(signals=matches,aadt=[(p['COSITE'],p['YEAR_'],p['AADT']) for p in selected('Annual_Average_Daily_Traffic')],
                realTimeFeatures=len(features('Real_Time_Traffic_Volume_and_Speed_All_Intervals_All_Directions_v2')))


def exclusions(row, metric):
    reasons = list(row[metric+'Reasons'])
    if metric=='count' and row['boundary']:
        reasons.append('boundary demand')
    if metric=='delay':
        if row['baseline']['delay'] is None:
            reasons.append('baseline under one completed traversal')
        if row['model']['delay'] is None:
            reasons.append('candidate under one completed traversal')
    return ' / '.join(reasons)


def export_rows(periods, advanced):
    yield ['role','start_ny','end_ny','start_unix','site','direction','bin','metric','unit','observed',
           'baseline','trial','baseline_error','trial_error','matched_reference','excluded_because',
           'observed_trips','baseline_trips','trial_trips','phase_seconds','frame_seconds','assumed_phase']
    for key,period in periods.items():
        trial = advanced or key=='valid_rejected'
        for row in period['rows']:
            for metric in ['count','delay']:
                why = exclusions(row,metric)
                y = row['observed'][metric]
                b,c = [row[k][metric] for k in ['baseline','model']]
                yield [key,*[datetime.fromtimestamp(row['start']+dt,ZONE).isoformat() for dt in (0,300)],
                       row['start'],row['site'],row['direction'],row['bin'],metric,
                       'vehicles/5 min' if metric=='count' else 's/vehicle',y,b,c if trial else None,
                       None if why else b-y,None if why or not trial else c-y,row['inclusive'][metric],why,row['observed']['n'],
                       row['baseline']['trips'],row['model']['trips'] if trial else None,row['knownSeconds'],
                       row['observed']['coveredSeconds'],row['assumed']]


def publish():
    lock = load('final-selection.json')
    fixed = json.loads((BASE/'frozen-model.json').read_bytes())
    periods = {k:load('final-'+k+'-result.json') for k in ['train','valid','test']}
    for p in periods.values():
        assert len(p['rows'])==168 and len({(r['id'],r['direction'],r['bin']) for r in p['rows']})==168
        assert max(x['massResidual'] for x in p['audit'])<1e-6
    geometry = fixed['geometry']
    for i,s in enumerate(geometry):
        for arm in 'WE':
            s['approaches'][arm]['linkLanes']=load('fdot.json')['signals'][i]['lanes'][arm]
        for a in s['approaches'].values():
            a['rate'] = [0]*12
    report = dict(geometry=geometry,periods=periods,publicData=fdot(geometry),
                  phaseAudit=load('test-clock.json')['audit'],base=lock['base'],choice=lock['choice'],
                  advanced=lock['advanced'],grid=len(lock['grid']),validation=lock['validation'],
                  passed=lock['advanced'] and periods['test']['scores']['pass'])
    if (DATA/'nov-boston-sensitivity.json').is_file():
        report['probe']=load('nov-boston-sensitivity.json')
        assert report['probe']['start']==periods['train']['start']
    if not lock['advanced'] and lock.get('rejected'):
        report['rejected']=load('final-rejected-valid.json')
        report['rejectedPhysics']=lock['rejected']
    with NamedTemporaryFile('w',dir=DATA,delete=False,newline='') as f:
        views = dict(periods)
        if report.get('rejected'):
            views['valid_rejected'] = report['rejected']
            views = {k:views[k] for k in ['train','valid_rejected','test']}
        csv.writer(f).writerows(export_rows(views,lock['advanced']))
    os.replace(f.name,DATA/'five-minute-errors.csv')
    report['csv'] = (DATA/'five-minute-errors.csv').read_bytes().decode('utf8')
    with NamedTemporaryFile('w',dir=PUBLIC,delete=False) as f:
        json.dump(report,f,separators=(',',':'),allow_nan=False)
    os.replace(f.name,PUBLIC/'florida-simulation-accuracy.local.json')
    print('Published',len(periods)*168,'approach intervals. All three checks passed:',report['passed'])
    print(report['publicData'])


if __name__=='__main__':
    import sys
    if sys.argv[1:]==['--inventory']:
        with (DATA/'fdot.json').open('x') as f:
            json.dump(fdot(json.loads((BASE/'frozen-model.json').read_bytes())['geometry']),f)
    else:
        publish()
