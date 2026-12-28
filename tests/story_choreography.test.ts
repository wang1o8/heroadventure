import { it, expect, vi } from 'vitest';
import { Container } from 'pixi.js';
import { StoryDirector } from '../src/world/storyDirector';
import { setAnimationClips } from '../src/world/animator';

it('plays the exact Living1c override to clip stop and tracks a moving subject until despawn', () => {
  const hero = { animator: { charId: '100', preload: vi.fn() }, sampleStoryFrame: vi.fn() };
  const npc = { x: 12, y: 14, a: 1, b: 2 };
  const camera = { update: vi.fn() };
  const director = new StoryDirector(hero as never, { findByUid: () => npc } as never, camera as never, () => new Container());
  setAnimationClips({ Z100_spe1c: { sr: 5, stop: 0.4, loop: false, f: ['a', 'b'] } },
    { '100': { ZLiving1c: 'Z100_spe1c' } });
  try {
    director.execute({ t: 'anim', uid: 0, a: 'Living1c' });
    director.execute({ t: 'cam', uid: 10034 });
    director.update(0.2);
    expect(hero.sampleStoryFrame).toHaveBeenLastCalledWith(0.2, 'unity:Living1c');
    npc.x = 42;
    director.update(0.3);
    expect(hero.sampleStoryFrame).toHaveBeenLastCalledWith(0.3, 'stand1');
    expect(director.cameraFocus?.x).toBe(42);
    director.execute({ t: 'despawn', uid: 10034 });
    expect(director.cameraFocus).toBeNull();
  } finally {
    setAnimationClips({});
  }
});
