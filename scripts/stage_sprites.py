from pathlib import Path
import json,os
base=Path(__file__).resolve().parents[1]
assets=base/'public/assets'
source=base.parent/'Sprite'
target=assets/'sprites'
stage=base/'sprite-stage'
def read(key):
    return json.loads((base/'public/data'/f'{key}.json').read_text(encoding='utf8'))
files={v['name']+'.png' for v in read('sprite_index').values()}
assert all(Path(name).name==name for name in files)
assert {f for v in read('animation_clips_all').values() for f in v['f']} <= files
assert files <= set(os.listdir(source))
if target.is_junction():
    assert target.resolve()==source.resolve()
    stage.mkdir(exist_ok=True)
    for name in sorted(files):
        if not (stage/name).exists():
            os.link(source/name,stage/name)
    assert set(os.listdir(stage))==files
    target.rmdir() # Windows junction only, never recurse into the shared source
    stage.rename(target)
assert set(os.listdir(target))==files
print(len(files),'canonical sprites')
