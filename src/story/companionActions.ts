import { BondType, type UIBonds } from '../systems/bondSystem';
import type { HeroProfileSystem } from '../core/heroAttributes';
import type { ScenarioVM } from './scenarioVM';
import type { StoryExecutionCallbacks } from './stateMachineEvaluator';

interface CompanionRuntime {
  heroProfile: HeroProfileSystem;
  uiBonds: UIBonds;
  scenario: ScenarioVM;
  findNpcByUid(uid: number): { id: string; name: string } | undefined;
  findPet(uid: number): { id: string; name: string } | undefined;
  mapId(): string | undefined;
  day(): number;
  notifyReact(): void;
  syncResidents(): void;
  showToast(text: string): void;
}

type Actions = Required<Pick<StoryExecutionCallbacks, 'onParty' | 'onTamePet' | 'onAffection'>>;

export function companionActions(runtime: CompanionRuntime): Actions {
  const { heroProfile, uiBonds, scenario, findNpcByUid, findPet, day, mapId,
    notifyReact, syncResidents, showToast } = runtime;
  return {
    onAffection: (uid, mode) => {
      const npc = findNpcByUid(uid);
      if (!npc) return;
      if (mode === 0 && !uiBonds.hasBond(npc.id, BondType.Marriage)) {
        uiBonds.bonds.push({ npcId: npc.id, npcName: npc.name, bondType: BondType.Marriage,
          day: day(), locationMapId: mapId() });
      } else if (mode === 1) uiBonds.dissolveBond(npc.id, BondType.Marriage);
      notifyReact();
    },
    onTamePet: uid => {
      const pet = findPet(uid);
      if (pet && heroProfile.adoptPet(pet.id)) {
        showToast(pet.name + ' đã đồng hành cùng bạn.');
        notifyReact();
      }
    },
    onParty: (uid, join) => {
      const npc = findNpcByUid(uid);
      if (!npc) return;
      if (join) {
        if (heroProfile.partyIds.size >= 5 && !heroProfile.partyIds.has(npc.id)) return;
        heroProfile.partyIds.add(npc.id);
        scenario.setFlag('joined_before_' + uid);
      } else heroProfile.partyIds.delete(npc.id);
      syncResidents();
      notifyReact();
    },
  };
}
