import UnityPy,json
e=UnityPy.load('../UILayout/defaultlocalgroup_assets_all.bundle')
s={};g={};r={};im={}
for o in e.objects:
 if o.type.name=='Sprite':s[o.path_id]=o.peek_name()
 if o.type.name=='GameObject':g[o.path_id]=o.peek_name()
 if o.type.name=='RectTransform':
  t=o.read_typetree()
  r[o.path_id]=[t['m_GameObject']['m_PathID'],t['m_Father']['m_PathID'],*[tuple(t[k].values()) for k in ['m_AnchorMin','m_AnchorMax','m_AnchoredPosition','m_SizeDelta']]]
 if o.type.name=='MonoBehaviour':
  t=o.read_typetree()
  if t.get('m_Sprite',{}).get('m_PathID'):im[t['m_GameObject']['m_PathID']]=t['m_Sprite']['m_PathID']
with open('hud-tree.txt','w',encoding='utf8') as f:
 for i,(go,p,*d) in r.items():
  path=[g[go]]
  while p in r:
   path.insert(0,g[r[p][0]]);p=r[p][1]
  print('/'.join(path),s.get(im.get(go),''),*d,file=f)
json.dump(s,open('skin-names.json','w'))
