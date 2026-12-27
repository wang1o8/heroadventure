"""Check the guide and common game panels against the built game with Python Playwright and Chromium installed."""
import re
import os
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
bundle = subprocess.check_output(['node','--input-type=module','-e', '''
import {build} from 'esbuild';
const code = `

import React from 'react';
import {createRoot} from 'react-dom/client';
import {CombatUI} from './src/ui/combatUI';
import {TutorialModal} from './src/react/PlatformModals';
import {DialogueUI} from './src/ui/dialogueUI';
import {PlayerState} from './src/core/playerState';
import {ShopModal} from './src/react/ShopModal';
import {GatheringModal} from './src/react/GatheringModal';
import {BountyBoardModal} from './src/react/BountyBoardModal';
import {BountyHunterManager} from './src/systems/bountySystem';
import {SleepModal} from './src/react/SleepModal';
(async()=>{
const player=new PlayerState();
player.registerFullItems(await(await fetch('./data/items_full.json')).json());
const root=createRoot(document.body.appendChild(document.createElement('div')));
const combat=new CombatUI({},()=>({}),()=>{},()=>{}); const npc=new DialogueUI({markMet:()=>{},isHostile:()=>false,getFavor:()=>2,getRank:()=>({label:'Sơ giao',color:'gold'})},{onClose:()=>{},onAction:(_,a)=>window.action=a,isMerchant:()=>true,canBond:()=>true});
const shared={player,resolveItem:id=>player.getItem(id),onClose:()=>{},silver:3200,stamina:100,mood:50,maxMood:100,maxStamina:100,skillLevel:1,currentHour:8,currentDay:1};
window.showPanel=(name)=>{
 if(npc.isOpen)npc.close();
 document.getElementById('combat-overlay').hidden=name!=='battle';
 if(name==='battle'){root.render(null);return;}
 const panel={TutorialModal,ShopModal,GatheringModal,BountyBoardModal,SleepModal}[name];
 if(!panel){root.render(null);npc.open({name:'Thiếu hiệp',portraitId:'100',id:'a',dialogues:{a:{text:'Xin chào, thiếu hiệp!',choices:[]}},greetingNode:'a'});return;}
 root.render(React.createElement(panel,{...shared,session:{kind:'mine',tier:1,possibleDrops:[],nodeName:'Sơn động'},quarter:10,day:1,cityMapId:'20100',bountyManager:new BountyHunterManager(),forge:{getTotalBonus:()=>({atk:1,def:1,maxHp:1,maxMp:1,spd:1})},recipes:[],inventory:[],items:['51225','51226','51227'].map(shared.resolveItem),lifeSkills:{getLevel:()=>1}}));
};
})();
`;
const result=await build({stdin:{contents:code,resolveDir:process.cwd()},bundle:true,write:false,
 jsx:'automatic',minify:true,platform:'browser'});
process.stdout.write(result.outputFiles[0].contents);
'''],cwd=root).decode('utf8')
server = subprocess.Popen(
    ['node', 'node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1',
     '--port', '5291', '--strictPort'], cwd=root, stdout=subprocess.PIPE,
)
try:
    assert server.stdout.readline(), 'Preview server failed to start'
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.environ.get('CHROMIUM_PATH'),
            args=['--enable-unsafe-swiftshader'],
        )
        page = browser.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))


        html=re.sub('<script.*?</script>','',Path('dist/index.html').read_text('utf8'),flags=re.S)
        page.route('http://127.0.0.1:5291/',lambda r:r.fulfill(content_type='text/html',body=html))
        page.goto('http://127.0.0.1:5291/')
        page.evaluate("document.getElementById('loading-overlay').remove()")
        page.add_script_tag(content=bundle)
        page.set_default_timeout(6000)
        page.wait_for_function('window.showPanel !== undefined')
        for name in ['ShopModal','GatheringModal','BountyBoardModal','SleepModal','npc']:
            page.evaluate('name=>window.showPanel(name)',name)
            page.wait_for_timeout(450)
            print(name,errors,page.locator('body').inner_text()[-95:])

        page.locator('.npc-orbit button').first.click()
        assert page.evaluate('window.action')=='trade'
        page.evaluate("window.showPanel('TutorialModal')")
        page.wait_for_function("document.querySelectorAll('.r-row-card.btn').length===55")
        for i in range(55):
            page.locator('.r-row-card.btn').nth(i).click()
            page.locator('img[src*=tutorial]').first.evaluate('el=>el.decode()')
        print('55 tutorial images loaded')
        page.evaluate("window.showPanel('battle')")
        page.click('#cbt-speed')
        assert page.inner_text('#cbt-speed')=='×2'
        page.get_by_text('Chiến báo',exact=True).first.click()
        assert page.locator('.combat-side').is_visible()
        for w,h in [(900,600),(640,480),(1280,720)]:
            page.set_viewport_size(dict(width=w,height=h))
            box=page.locator('#cbt-mode-tabs').bounding_box()
            print(w,box)
            assert box['x']>=0 and box['x']+box['width']<=w+1 and box['y']+box['height']<=h+1
            assert page.locator('#cbt-speed').is_visible()

        assert not errors,errors
finally:
    server.terminate()
    server.wait()
