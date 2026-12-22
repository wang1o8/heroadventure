from pathlib import Path
import UnityPy
base=Path(__file__).resolve().parents[1]
out=base/'public/assets/ui'
out.mkdir(exist_ok=True)
env=UnityPy.load(str(base.parent/'UILayout/defaultlocalgroup_assets_all.bundle'))
wanted=set('StateCoinBg Coin StateBg TeamStateBarBg TeamStateBar_Mod TeamStateBar_Stamina Mod State_Rep Stamina MainStoryLog0 MainStoryTag0 head_bk head_2 MemberHealthBg MemberHealth Days TimePanel_Overlay TimePanel_Wheel TimePanel_Text TimePanel_Sun TimePanel_Moon icon_juese icon_wupin icon_wuxue icon_wudao ui_xiazai ui_cundang ui_shezhi ui_ditu Main_Story Button_Map'.split())
for o in env.objects:
    if o.type.name=='Sprite' and o.peek_name() in wanted | {'hp_red','hp_blue','hp_red_bk','hp_blue_bk','RoamingHud'}:
        sprite=o.read()
        print(sprite.m_Name,sprite.image.size)
        sprite.image.save(out/(sprite.m_Name+'.png'))
