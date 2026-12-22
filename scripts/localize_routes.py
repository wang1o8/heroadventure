from pathlib import Path
import json
base=Path(__file__).resolve().parents[1]
data=base/'public/data'
loc={row['$k']:row['$v'] for row in json.loads((base/'scripts/LocDataSingleLanguage_Vietnamese.decoded.json').read_text(encoding='utf8'))['__items']}
idx=json.loads((data/'maps_index.json').read_text(encoding='utf8'))
cal=json.loads((data/'npc_calendar.json').read_text(encoding='utf8'))
def save(p,x):p.write_text(json.dumps(x,ensure_ascii=False,separators=(',',':')),encoding='utf8')
for row in idx:
    mid=row['id']
    value=loc.get('MapName_'+mid)
    if not value or not row['name'].startswith('Bản đồ '):continue
    file=data/'maps'/(mid+'.json')
    name=value+' ('+mid+')'
    raw=file.read_text(encoding='utf8')
    before,sep,tail=raw.partition(',"layers":')
    if not sep:raise ValueError(mid)
    meta=json.loads(before+'}')
    meta['name']=row['name']=cal['names'][mid]=name
    file.write_text(json.dumps(meta,ensure_ascii=False,separators=(',',':'))[:-1]+sep+tail,encoding='utf8')
save(data/'maps_index.json',idx)
save(data/'npc_calendar.json',cal)
print('localized',sum(not i['name'].startswith('Bản đồ ') for i in idx))
