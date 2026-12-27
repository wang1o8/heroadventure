import { expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { mapMusic } from '../src/core/audio';
import slots from '../src/core/bgmSlots.json';
import animations from '../src/combat/kungfuAnimations.json';
import kungfu from '../public/data/kungfu_full.json';

it('keeps internal techniques out of the dedicated attack animation table', () => {
  const internal = kungfu.filter(k => k.category === 'internal');
  expect(internal).toHaveLength(110);
  expect(kungfu.filter(k => !(k.id in animations))).toEqual(internal);
});

it('selects available map ambience and fame override from BgmConfig', () => {
  for (const id of slots.tracks) expect(existsSync('public/assets/audio/bgm/' + id + '.mp3')).toBe(true);
  expect(mapMusic('500', 5, 1)).toBe('1042');
  expect(mapMusic('500', 10, 1)).toBe('bg01');
  expect(mapMusic('1000', 5, 5)).toBe('1030');
  expect(mapMusic('1000', 5, 6)).toBe('1039');
});
