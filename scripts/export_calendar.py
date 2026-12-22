"""Join Unity schedules, paths, exact sprite IDs and Vietnamese names."""
from pathlib import Path
import json,re,sys
from decode_character_pool import OdinRefDecoder
base=Path(__file__).resolve().parents[1]
data=base/'public/data'
def read(k):return json.loads((data/(k+'.json')).read_text(encoding='utf8'))
def decode(k):
    raw=json.loads((base.parent/'Config/json'/(k+'.json')).read_text(encoding='utf8'))
    result=OdinRefDecoder(bytes(raw['serializationData']['SerializedBytes'])).parse()
    return {i['$k']:i['$v'] for i in result['__items']}
paths=decode('MapNpcPathData')
calendar=decode('SchedulData')
loc=decode('LocDataSingleLanguage_Vietnamese')
pool={v['uid']:v for v in read('character_pool_map').values()}
portraits=read('portrait_by_name')
clips=read('animation_clips_all')
names={m['id']:m['name'] for m in read('maps_index')}
slots={}
routes={}
actors={}
for rec in calendar.values():
    slots[rec['Uid']]=[dict(start=t['beginQuarter'],end=t['endQuarter'],mapId=str(t['mapID']),a=t['exitPos']['_0'],b=t['exitPos']['_1']) for t in rec['timeDataList']['__items']]
for mid,group in paths.items():
    routes[mid]=[]
    for i,n in enumerate(group['__items']):
        points=[]
        for p in n['listPosData']['__items']:
            points.append(dict(a=p['pos']['_0'],b=p['pos']['_1'],dir=p['dir'],min=p['timeLimit']['_0'],max=p['timeLimit']['_1'],work=p['isWorkingPlace'],quarter=p['isUnitQuarter']))
        routes[mid].append(dict(uid=n['npcID'],auto=n['isAutoCreate'],key=f'{mid}:{i}',job=n['jobID'],faction=n['factionID'],respawn=n['respawnTime'],points=points))
def clean(v):return re.sub(r'<[^>]*>','',v or '').strip()
for uid in set(slots)|{r['uid'] for a in routes.values() for r in a}:
    if uid not in pool:
        print('No character record',uid)
        continue
    v=pool[uid]
    model=next((s for s in v['AvatarR'] if 'Z'+s+'_stand1' in clips),v['model'])
    name=' '.join(clean(loc.get('CharaName_'+v[k],v[k])) for k in ('surname','given') if v.get(k)).strip()
    name=name or clean(loc.get('CharaName_'+(v.get('stranger') or ''))) or v['uname']
    hello=loc.get('NpcHello_'+v['uname']+'_Common',loc['NpcHello_通用_Common'])
    hello=next((clean(x) for x in hello.split('|') if '{' not in x and clean(x)),'Có chuyện gì không?')
    actors[uid]=dict(name=name,spriteId=model,portraitId=v['portrait'],hello=hello)
missing=[u for u,a in actors.items() if not (base/'public/assets/sprites'/('Z'+a['spriteId']+'_stand1_01.png')).exists()]
print('missing stand',len(missing),missing[:25])
print('missing portrait',sum(a['portraitId'] not in portraits for a in actors.values()))
print('actors',len(actors),'schedules',len(slots),'slots',sum(map(len,slots.values())),'paths',sum(map(len,routes.values())))
(data/'npc_calendar.json').write_text(json.dumps(dict(actors=actors,slots=slots,routes=routes,names=names),ensure_ascii=False,separators=(',',':')),encoding='utf8')
