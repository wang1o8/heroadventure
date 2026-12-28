import { expect, it } from 'vitest';
import { frameAt, getClipMeta, setAnimationClips } from '../src/world/animator';
import { mapMusic } from '../src/core/audio';

const clip = { sr: 6, stop: 1, f: ['a','b','c'], loop: true };
it('holds the final sprite until the authored loop boundary', () => {
  expect(frameAt(clip, .85)).toBe(2);
  expect(frameAt(clip, 1)).toBe(0);
  expect(frameAt({...clip, loop: false}, 2)).toBe(2);
});
it('resolves battle idle and front-only controller overrides', () => {
  setAnimationClips({Z100_pose: clip}, {'100': {ZBattleIdle:'Z100_pose', ZHello:'Z100_pose'}});
  expect(getClipMeta('100','B','unity:Hello')).toBe(clip);
  expect(getClipMeta('100','Z','stand2')).toBe(clip);
  expect(getClipMeta('101','B','unity:Hello')).toBeNull();
});
it('changes map 500 ambience at both night boundaries', () => {
  expect([2,3,8,9].map(h=>mapMusic('500',h,0))).toEqual(['bg01','1042','1042','bg01']);
});
