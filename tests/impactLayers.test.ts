import { expect, it } from 'vitest';
import { impactLayers } from '../src/combat/impactLayers';

it('places guard and reflection on actual recipients and preserves numbers under the sprite cap', () => {
  const hit = { unitId:'a', gx:8, gy:2, amount:5, isCrit:false, isHeal:false };
  const reflect = {...hit, unitId:'b', gx:1, vfxRole:'shield' as const};
  const layers = impactLayers([[2,2],[3,2],[4,2],[5,2],[6,2],[7,2],[8,2]], [hit, reflect, reflect], 'fire');
  expect(layers[0].cells[0]).toEqual([8,2]);
  expect(layers[1]).toEqual({ role:'shield', cells:[[1,2]], events:[reflect,reflect] });
  expect(layers.flatMap(layer=>layer.cells)).toHaveLength(6);
});
