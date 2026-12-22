import json
from convert_data import MAPS_OUT, MONO_SRC, parse_mono
count=0
for path in sorted(MAPS_OUT.glob('*.json'),key=lambda p:p.stem not in ('10030','20200','20300')):
    if not (MONO_SRC/(path.stem+'.jsonl.gz')).exists(): continue
    mono=parse_mono(path.stem)
    raw=path.read_text(encoding='utf8')
    metadata={k:mono[k] for k in ('doors','blockers')}
    if not any(b.get('passPos') for b in mono['blockers']) and not mono['doors']: continue
    prefix,sep,_=raw.rpartition(',"doors":')
    assert sep and ',"blockers":' in _
    new=prefix+','+json.dumps(metadata,separators=(',',':'))[1:]
    json.loads(new)
    path.write_text(new,encoding='utf8')
    count+=1
print('Updated',count,'maps')
