"""Run against the built game with Python Playwright and Chromium installed."""
import os
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
bundle = subprocess.check_output(['node','--input-type=module','-e', '''
import {build} from 'esbuild';
const code = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { StoryEventModal } from './src/react/StoryEventModal';
import { StoryEngine } from './src/story/storyEngine';
import { ScenarioVM } from './src/story/scenarioVM';
(async()=>{
 const engine=new StoryEngine();
 await engine.init();
 const scenario=new ScenarioVM();
 scenario.setFlag('UnlockInviting-10001');
 const ctx={scenario, flags:scenario.flags, partyUids:new Set(),getNpcRelation:()=>80,
   completedStories:engine.completedStories};
 const entry=await engine.invitationFor(10001,ctx);
 const calls=[];
 const callbacks={scenario, playerName:'Vô Danh',evalContext:()=>ctx,
   onParty:(uid,join)=>calls.push([uid,join]),onTravel:()=>{}};
 const root=createRoot(document.body);
 root.render(React.createElement(StoryEventModal,{engine,story:entry.graph,callbacks,
    initialNodeId:entry.initialNodeId,onClose:()=>{
      window.result={calls,wait:engine.getSuspendedNodeIds(entry.graph.id,scenario)};
      root.unmount();
    }}));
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

        page.route('http://127.0.0.1:5291/',lambda r:r.fulfill(content_type='text/html',body='<body></body>'))
        page.goto('http://127.0.0.1:5291/')
        page.add_script_tag(content=bundle)
        page.wait_for_function('window.result || document.querySelector(".vn-story-stage")')
        print('First invitation',page.locator('body').inner_text()[:140])
        page.wait_for_function('window.result',timeout=40000)
        result=page.evaluate('window.result')
        print(result)
        assert result == {'calls':[[10001,True]],'wait':['n25']},result
        assert not errors,errors
finally:
    server.terminate()
    server.wait()
