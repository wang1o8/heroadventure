from pathlib import Path
import os,json,re,UnityPy
os.chdir(Path(__file__).resolve().parents[1])
def read(key): return json.loads(Path('public/data/'+key+'.json').read_text(encoding='utf8'))
def save(key,data): Path('public/data/'+key+'.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf8')
def decoded(k):return {r['$k']:r['$v'] for r in json.load(open('scripts/'+k+'.decoded.json',encoding='utf8'))['__items']}
loc=decoded('LocDataSingleLanguage_Vietnamese');paths=decoded('MapNpcPathData')
pool={v['uid']:v for v in read('character_pool_map').values()}

names={}
for key,value in loc.items():
    match=re.search(r'CityIcon_(\d+)_boxName_txtName$',key)
    if match:names[match[1]]=value
for key,value in loc.items():
    match=re.search(r'^(\d+)_boxTag_MapName_(\d+)(?:_\d+)?_txtName$',key)
    if match and match[1]!=match[2]:names.setdefault(match[2],value)
names.update({'1100':'Vô Danh Tiểu Thôn','1101':'Khách Điếm Vô Danh','1105':'Tiệm Thợ Rèn','10030':'Ngoại ô Sở Tương'})
index=read('maps_index')
for row in index:
    id=row['id']
    if id not in names:continue
    row['name']=names[id]+' ('+id+')'
    m=read('maps/'+id)
    m['name']=row['name']
    save('maps/'+id,m)
save('maps_index',index)
npcs=read('npcs')
for n in npcs:
    if n['id']=='npc_ly_su_su':n['poolKey']='洛千雪'
    if n['id']=='npc_hoa_thanh_thanh':n['poolKey']='华青青'
    if not n.get('poolKey'):continue
    v=next(v for v in pool.values() if v['uname']==n['poolKey'])
    uid=v['uid']
    n.update(uid=uid,spriteId=v['AvatarR'][0],portraitId=v['Portait'])
    if uid in (10084,10092):continue
    mid={20025:1101,20006:1105}.get(uid,1100)
    rec=next(x for x in paths[mid]['__items'] if x['npcID']==uid)
    pos=rec['listPosData']['__items'][0]['pos']
    n.update(mapId=str(mid),a=pos['_0'],b=pos['_1'])
save('npcs',npcs)
chapters=json.loads(json.dumps(read('scenarios')).replace('10030','1100'))
for c in chapters:
    for s in c['steps']:
        if s['doneFlag']=='talked_npc_hoa_tu_nuong':s.update(actionTarget='1101',hint='Đến khách điếm tại ô (35, 21) trong thôn để gặp Hoa Tứ Nương.')
save('scenarios',chapters)
lines=[]
for i in (1,2):
    env=UnityPy.load('../ScenarioStateMachine/scenario/role1-1_'+str(i)+'.asset.bundle')
    nodes={o.path_id:o.read_typetree() for o in env.objects if o.type.name=='MonoBehaviour'}
    graph=next(n for n in nodes.values() if 'nodes' in n)
    for ref in graph['nodes']:
        t=nodes.get(ref['m_PathID'],{})
        key=t.get('text','')
        if t.get('m_Name')!='对话' or not key.startswith(('syy_yanchu_','Role1-1_2_')):continue
        lines.append(dict(key=key,speaker=t['NpcID'],text=re.sub(r'<[^>]+>|\{yell\}','',loc[key])))
save('opening',lines)
print('opening',len(lines),'maps',len(names))
