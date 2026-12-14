"""Cache public FDOT GIS features for the SR-436 study. Preserve any existing extraction."""
import json
from pathlib import Path
import subprocess
from urllib.parse import urlencode

DATA = Path(__file__).resolve().parents[1]/'data/mgctm/accuracy-20261213'
LAYERS = ('Traffic_Signal_Locations', 'Number_of_Lanes', 'Maximum_Speed_Limit',
          'Annual_Average_Daily_Traffic', 'Real_Time_Traffic_Volume_and_Speed_All_Intervals_All_Directions_v2')
URL = 'https://services1.arcgis.com/O1JpcwDW8sjYuddV/ArcGIS/rest/services/'
QUERY = urlencode(dict(geometry='-81.385,28.661,-81.370,28.665', geometryType='esriGeometryEnvelope',
                       inSR=4326,outSR=4326,outFields='*',spatialRel='esriSpatialRelIntersects',
                       where='1=1', f='geojson'))


def main():
    DATA.mkdir(exist_ok=True)
    for name in LAYERS:
        target = DATA/(name+'_TDA.geojson')
        if target.exists():
            print('Retained',target.name)
            continue
        url=URL+name+'_TDA/FeatureServer/0/query?'+QUERY
        raw=subprocess.check_output(['curl','--fail','--silent','--show-error','--max-time','45',url])
        content=json.loads(raw)
        if content.get('type')!='FeatureCollection' or content.get('exceededTransferLimit'):
            raise ValueError('Incomplete FDOT collection for '+name)
        with target.open('xb') as f:
            f.write(raw)
        print(name,len(content['features']))


if __name__=='__main__':
    main()
