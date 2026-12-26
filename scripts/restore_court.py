import json
from pathlib import Path
from fix_localization_and_stories import Translator, sanitize_story_flag, sanitize_story_prop, CJK_RE

root = Path(__file__).resolve().parents[1]
from export_all_stories import load_master_graph_nodes, compile_condition, get_port_targets

chapters = json.loads((root/'public/data/story/story_chapters.json').read_text('utf8'))['chapters']
ids = {sid for ch in chapters if ch['category'] in ('main_court','regions_cities','sects_factions','partners_pets','side_dynamic','dlc_routes') for sid in ch['stories']}
objects, stories = load_master_graph_nodes()
raw = {}
for graph in stories:
    sid = graph['m_Name']
    if sid not in ids:
        continue
    nodes = {n['m_PathID']:objects[n['m_PathID']] for n in graph['nodes'] if n['m_PathID'] in objects}
    raw[sid] = {}
    for j,(pid,(cls,t)) in enumerate(nodes.items()):
        ports = {key:get_port_targets(t,key) for key in ('conditions','exitConditions','stateIn','state','conditionPort')}
        condition = compile_condition(cls,t) if 'Condition' in cls else None
        raw[sid][str(pid)] = ['n'+str(j),cls,None,ports,condition]
assert set(raw)==ids, 'Missing directed story graph'

graphs = {}
for f in (root/'public/data/story/graphs').glob('g*.json'):
    graphs.update(json.loads(f.read_text('utf8')))
tr = Translator()
out = {}
counts = {}
for sid, nodes in raw.items():
    graph = graphs[sid]
    patch = {}
    def paths(pid, direction, seen=()):
        if pid in seen:
            raise ValueError((sid,pid))
        name, cls, data, links, condition = nodes[str(pid)]
        if not condition:
            return []
        c = dict(condition)
        for k, value in c.items():
            if not isinstance(value,str) or not CJK_RE.search(value):
                continue
            if k=='tag': c[k]=sanitize_story_flag(value,tr)
            elif k=='prop': c[k]=sanitize_story_prop(value,tr)
            else: c[k]=tr.translate_text(value)
        rest = [path for x in links.get(direction,[]) for path in paths(x,direction,seen+(pid,))]
        return [[c]+path for path in rest] or [[c]]
    def grouped(roots, direction):
        branches=[]
        for pid in roots:
            for row in paths(pid,direction):
                if row not in branches: branches.append(row)
        if not branches: return []
        if len(branches)==1: return branches[0]
        return [{'c':'AnyBranch','branches':branches}]
    exits=[]
    for name,cls,data,links,cond in nodes.values():
        if cls in ('StoryOpenNode','StoryStartPlayNode'):
            field,port = ('openConds','conditions') if cls=='StoryOpenNode' else ('playConds','conditionPort')
            rows=grouped(links.get(port,[]),'stateIn')
            if rows and rows[0]['c']=='AnyBranch': patch[field]=rows
            exits.extend(links.get('exitConditions',[]))
        elif cls in ('HoldNode','ChoiceTextDialogNode','RandomNode') and name in graph['nodes']:
            rows=grouped(links.get('conditionPort',[]),'state' if cls=='HoldNode' else 'stateIn')
            old=graph['nodes'][name].get('conds',[])
            if rows and (len(rows)>len(old) or rows[0]['c']=='AnyBranch'):
                patch[name]=rows
                counts[cls]=counts.get(cls,0)+1
    if exits:
        rows=grouped(exits,'state')
        if rows:patch['exitConds']=rows
    if patch:out[sid]=patch
print(len(out),counts)
background = [sid for sid in sorted(ids) if graphs[sid].get('headless') and not graphs[sid].get('maps')]
(root/'src/story/backgroundStories.json').write_text(json.dumps(background,indent=2),'utf8')
(root/'src/story/courtConditions.json').write_text(json.dumps(out,ensure_ascii=False,indent=1),'utf8')

# Use a named speaker when the scene has no localized quest title.
dialogs = {}
for f in (root/'public/data/story/dialogs').glob('*.json'):
    dialogs.update(json.loads(f.read_text('utf8')))
actors = json.loads((root/'public/data/npc_calendar.json').read_text('utf8'))['actors']
pets = {p['uid']:p['name'].split(' (')[0] for p in json.loads((root/'public/data/pets_full.json').read_text('utf8'))}
titles = {}
for chapter in chapters:
    if chapter['category'] not in ('regions_cities','sects_factions','partners_pets'):
        continue
    for number, sid in enumerate(chapter['stories'], 1):
        g = graphs[sid]
        if g.get('title') and g['title'] != sid:
            continue
        speakers = [s.get('n') for k in g['scens'] for s in dialogs.get(k,{}).get('s',[])
                    if s.get('t') == 'talk' and s.get('uid') and s.get('n')]
        label = next((n for n in speakers if not any(x in n for x in ('#','{','Role','_'))), 'Sự kiện')
        titles[sid] = f"{chapter['title']} · {label} ({number})"
        if chapter['category'] == 'partners_pets':
            import re
            match = re.match(r'^[RA](\d+)',sid)
            if not match: continue
            uid = int(match[1])
            name = pets.get(uid) or actors.get(str(uid),{}).get('name')
            if not name or '#' in name: continue
            conditions = g.get('openConds',[])
            if any(c['c']=='TriggerNpcFunctionCondition' for c in conditions):
                titles[sid] = 'Mời ' + name + ' đồng hành'
            elif any(c['c']=='StangerNameCondition' and not c.get('neg') for c in conditions):
                titles[sid] = 'Lần đầu gặp ' + name
            elif any(n['t']=='bonds' for n in g['nodes'].values()):
                titles[sid] = 'Kết duyên cùng ' + name
            else:
                titles[sid] = f"{name} · {chapter['title']} ({number})"
(root/'src/story/regionTitles.json').write_text(json.dumps(titles,ensure_ascii=False,indent=1),'utf8')
