from decode_character_pool import OdinRefDecoder,ROOT
import json
for key in ['LocDataSingleLanguage_Vietnamese','MapNpcPathData','StoryConfig']:
 src=ROOT/'Config/json'/(key+'.json')
 obj=json.loads(src.read_text(encoding='utf8'))
 d=OdinRefDecoder(bytes(obj['serializationData']['SerializedBytes'])).parse()
 print(key,list(d)[:10],len(d.get('__items',[])),str(d)[:500],flush=True)
 (ROOT/'web-game/scripts'/(key+'.decoded.json')).write_text(json.dumps(d,ensure_ascii=False),encoding='utf8')
