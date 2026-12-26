"""Read the item and achievement reference tables for the menu."""
from pathlib import Path
import re,json,UnityPy
from decode_character_pool import OdinRefDecoder
root=Path(__file__).resolve().parents[1]
out=root/'public/assets/ui/items'
out.mkdir(exist_ok=True)
def decode(key):
    src=root.parent/'Config/json'/(key+'.json')
    raw=json.loads(src.read_text(encoding='utf8'))
    return {e['$k']:e['$v'] for e in OdinRefDecoder(bytes(raw['serializationData']['SerializedBytes'])).parse()['__items']}
loc=decode('LocDataSingleLanguage_Vietnamese')
def clean(v):return re.sub(r'<[^>]+>','',v or '').strip()
ACHIEVEMENT_PARAM_VI = {
    '臂力': 'Tý Lực',
    '体质': 'Thể Chất',
    '敏捷': 'Mẫn Tiệp',
    '悟性': 'Ngộ Tính',
    '福缘': 'Phúc Duyên',
    '医术': 'Y thuật',
    '毒术': 'Độc thuật',
    '暗器': 'Ám khí',
    '轻功': 'Khinh công',
    '拳掌': 'Quyền chưởng',
    '御剑': 'Ngự kiếm',
    '耍刀': 'Sái đao',
    '长兵': 'Trường binh',
    '短兵': 'Đoản binh',
    '乐器': 'Âm luật',
    '等级': 'Cấp độ',
    '名声级别': 'Danh vọng',
    '毒物': 'Độc vật',
    '酒': 'Rượu',
    '食物': 'Lương thực',
}
def norm_params(ps):
    out = list(ps or [])
    if len(out) > 1 and isinstance(out[1], str):
        out[1] = ACHIEVEMENT_PARAM_VI.get(out[1], out[1])
    return out
ach=[dict(id=v['Uid'],name=clean(loc.get('AchievementName_'+k)),tip=clean(loc.get('AchievementTip_'+k)),secret=v['IsSecret'],points=v['TraitPoints'],params=norm_params(v['TargetParams']['__items']),type=v['EmType']) for k,v in decode('AchievementData').items()]
items=[dict(id=v['Uid'],name=clean(loc.get('ItemName_'+k)),price=v['Price'],icon=v['Icon'],desc=clean(loc.get('ItemInfo_'+k))) for k,v in decode('ItemData').items() if loc.get('ItemName_'+k)]
wanted={i['icon'] for i in items if i['icon']}
env=UnityPy.load(str(root.parent/'UILayout/defaultlocalgroup_assets_all.bundle'))
icons={}
for o in env.objects:
    if o.type.name=='Sprite' and o.peek_name() in wanted:
        name=o.peek_name()
        sp=o.read()
        if name not in icons or abs(sp.m_Rect.width-90)<abs(icons[name].m_Rect.width-90): icons[name]=sp
for name,sp in icons.items():
    target=out/('item_'+str(sp.object_reader.path_id)+'.png')
    if not target.exists():sp.image.save(target)
for i in items:
    sp=icons.get(i['icon'])
    i['image']='./assets/ui/items/item_'+str(sp.object_reader.path_id)+'.png' if sp else None
print(len(ach),len(items),len(icons),sum(bool(i['desc']) for i in items))
(root/'public/data/handbook.json').write_text(json.dumps(dict(achievements=ach,items=items),ensure_ascii=False,separators=(',',':')),encoding='utf8')
