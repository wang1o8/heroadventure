import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { Texture } from 'pixi.js';
import { CharacterAnimator, setAnimationClips, getClipMeta } from '../src/world/animator';
import { loadResidentPose, npcSprite } from '../src/world/npcAppearance';

const data = (name: string) => JSON.parse(readFileSync('public/data/' + name + '.json', 'utf8'));
it('preserves the two temple residents, including the bound pose, from actor data', () => {
  const actors = data('npc_calendar').actors;
  setAnimationClips(data('animation_clips_all'), data('animator_overrides'));
  for (const uid of [10084, 10092]) {
    const id = npcSprite(uid, '277');
    expect(id).toBe(actors[uid].spriteId);
    expect(npcSprite(uid)).toBe(id);
    expect(npcSprite(uid, '123')).toBe('123');
    expect(getClipMeta(id, 'Z', 'sit')?.f[0]).toMatch(new RegExp('^Z'+id+'_'));
  }
});
it('retries an initially unavailable sprite without loading the generic guard', async () => {
  const requests: string[] = [];
  const fake = class {
    onerror!: () => void;
    onload!: () => void;
    set src(s: string) {
      requests.push(s);
      queueMicrotask(() => requests.length === 1 ? this.onerror() : this.onload());
    }
  };
  vi.stubGlobal('Image', fake);
  vi.stubGlobal('window', { setTimeout, clearTimeout });
  const tex = Texture.EMPTY;
  vi.spyOn(Texture, 'from').mockReturnValue(tex);
  setAnimationClips({Z114_stand1: {sr:6, loop:true, stop:1, f:['Z114_stand1_01.png']}});
  try {
    expect(await loadResidentPose(new CharacterAnimator('114'), () => false)).toBe(tex);
    expect(requests).toEqual(Array(2).fill('./assets/sprites/Z114_stand1_01.png'));
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
