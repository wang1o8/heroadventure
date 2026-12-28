import { CharacterAnimator, getClipMeta } from './animator';

// npcs_full and npc_calendar agree on these identities even when a story
// spawn has no sprite or carries the generic constable placeholder.
const openingSprites: Readonly<Record<number, string>> = { 10084: '281', 10092: '114' };

export function npcSprite(uid: number | undefined, sprite?: string): string {
  const original = uid && openingSprites[uid];
  if (original && (!sprite || sprite === '277' || sprite === '0')) return original;
  return sprite || '277';
}

export async function loadResidentPose(animator: CharacterAnimator, disposed: () => boolean) {
  await animator.preload(['stand1'], ['Z', 'B']);
  if (disposed()) return null;
  const pose = animator.sample(0);
  if (pose) return pose;
  if (getClipMeta(animator.charId, 'Z', 'stand1') || getClipMeta(animator.charId, 'Z', 'stand2')) {
    // A known actor may be waiting on several hundred concurrent texture requests.
    // Retry their own idle with an alternate pose, never replace them with a guard.
    await animator.preload(['stand1', 'stand2'], ['Z']);
    return disposed() ? null : animator.sample(0);
  }
  const fallback = new CharacterAnimator('277');
  await fallback.preload(['stand1']);
  return disposed() ? null : fallback.sample(0);
}
