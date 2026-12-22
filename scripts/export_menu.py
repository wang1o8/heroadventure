from pathlib import Path
import UnityPy,json
root=Path(__file__).resolve().parents[1]
out=root/'public/assets/ui/menu'
out.mkdir(parents=True,exist_ok=True)
names='Button 3|Button 4|Package38|Panel 15|head_bk|head_2|side_deco|Close|content_bg|SaveSlot_NameBg|SaveSlot_Valid|SaveSlot_InValid|TitleButton|MainStoryLog0|Item_0|Tip1|Tip2|menu10|panel4|Panel10|Panel11|bg_diabn|right_title_bg|cube_bg|line_light|spot|spot_1|tagBg|txtBg|task5|Btn|InfoDeco|CharacterFrame_Banner|MemberHealth|ActorFrameBg|HpBar|Barter4|btnbg|button_bag5|button_Role|button_nengli|icon_juese|icon_wupin|icon_wuxue|icon_wudao|ui_shezhi|ui_ditu|Main_Story|ui_cundang|Coin|State_Rep|Stamina|TeamStateBarBg|TimePanel_Overlay|Button|Panel5|Panel2|Barter1|Title|Bg'.split('|')
names += ['caikuang', 'famu', 'caiyao', 'cuidiao', 'zhuochong', 'bingqi_dazao', 'hujia', 'shiwu', 'danyao', 'hecheng', 'zihua', 'shuji', 'gudong', 'shoushi', 'baodan', 'koucai', 'jingshang', 'tansuo', 'shitu', 'xunshou', 'anqu', 'dianxue', 'xiadu', 'jiguan', 'tuxi']
env=UnityPy.load(str(root.parent/'UILayout/defaultlocalgroup_assets_all.bundle'))
index={}
for o in env.objects:
 if o.type.name!='Sprite' or o.peek_name() not in names:continue
 sp=o.read()
 key=sp.m_Name.replace(' ','_')
 if key in index:key+='_'+str(o.path_id)
 img=sp.image
 img.save(out/(key+'.png'))
 index[key]=[img.size,list(vars(sp.m_Border).values()) if hasattr(sp.m_Border,'__dict__') else str(sp.m_Border)]
print(index)
