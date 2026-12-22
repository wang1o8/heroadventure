import assert from 'node:assert/strict'
import { CameraController } from '../src/core/camera'
import { gridToWorld } from '../src/core/isoMath'
const c=new CameraController()
const bounds={minA:0,minB:0,maxA:100,maxB:100,minX:-3200,minY:-3300,maxX:3200,maxY:0}
for(const [w,h] of [[640,360],[1280,720],[1440,900],[1920,1080],[1024,650]]) {
 c.resize(w,h)
 c.configure(null,bounds)
 c.snapToTarget(40,40,...gridToWorld(40,40))
 assert.equal(c.zoom,h/360)
 for(const [x,y] of [[0,0],[w/2,h/2],[w-1,h-1]]) {
  const [u,v]=c.worldToScreen(...c.screenToWorld(x,y))
  assert(Math.hypot(x-u,y-v)<1e-6)
 }
 c.panByScreenDelta(50,70)
 const before=c.screenToWorld(w/2+40,h/2+10)
 c.zoomAt(1.35,40,10)
 const after=c.screenToWorld(w/2+40,h/2+10)
 assert(Math.hypot(before[0]-after[0],before[1]-after[1])<1e-6)
 c.fitBounds()
 const rect=c.getVisibleWorldRect(0)
 assert(rect.left<=bounds.minX && rect.bottom>=bounds.maxY)
 c.follow()
 assert.equal(c.zoom,h/360)
 c.configure({noScrolling:true,anchorTile:{x:6,y:7}},bounds)
 c.snapToTarget(8,9,...gridToWorld(8,9))
 assert.deepEqual([c.x,c.y],gridToWorld(6,7))
 console.log(w,h,'ok')
}
