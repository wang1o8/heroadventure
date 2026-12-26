import type { StoryExecutionCallbacks } from './stateMachineEvaluator';
import type { FactionManager } from '../systems/factionSystem';
import type { ScenarioVM } from './scenarioVM';
import type { NpcCalendar } from '../world/npcCalendar';
import type { NpcDef } from '../types';
import type { RelationStore } from '../core/relations';

interface FactionRuntime {
  factionManager: FactionManager;
  scenario: ScenarioVM;
  relations: RelationStore;
  getCalendar(): NpcCalendar;
  findNpcByUid(uid: number): NpcDef | undefined;
  refreshRelations(): void;
  syncDiscovery(): void;
  notifyReact(): void;
  openFaction(): void;
  showToast(message: string, duration?: number): void;
}

export function factionActions(runtime: FactionRuntime): StoryExecutionCallbacks {
  const { factionManager, scenario, relations, getCalendar, findNpcByUid,
    refreshRelations, syncDiscovery, notifyReact, openFaction, showToast } = runtime;
  return {
    onNpcFaction: (npcUid, mode, jobId) => {
      const found = findNpcByUid(npcUid);
      if (found && mode === 0 && jobId) {
        const route = Object.values(getCalendar().data.routes).flat().find(r => r.job === jobId && r.faction);
        const fac = factionManager.getFaction(route?.faction ?? jobId);
        if (fac) {
          found.faction = fac.name;
          found.factionId = fac.uid;
        }
      } else if (found && mode === 1) {
        found.faction = 'Tự do';
        found.factionId = 0;
      }
    },
    onFactionChange: (faction, mode, _quitType, keepVal) => {
      const facEntry = faction
        ? factionManager.getFaction(faction)
        : factionManager.joinedFactionId
          ? factionManager.getFaction(factionManager.joinedFactionId)
          : undefined;
      const factionName = facEntry?.name || faction || factionManager.joinedFactionId || '';
      if (mode === 0) {
        if (!facEntry) return false;
        if (factionManager.joinedFactionId !== facEntry.id) {
          const result = factionManager.joinFaction(facEntry.id);
          if (!result.ok) {
            showToast(result.message);
            return false;
          }
        }
        if (factionName) {
          scenario.setFlag(`Gia nhập ${factionName}`);
          scenario.removeFlag(`Rời khỏi ${factionName}`);
        }
        if (faction && faction !== factionName) {
          scenario.setFlag(`Gia nhập ${faction}`);
          scenario.removeFlag(`Rời khỏi ${faction}`);
        }
        scenario.setFlag('Gia Nhập Môn Phái');
      } else {
        if (
          !faction ||
          factionManager.joinedFactionId === faction ||
          factionManager.joinedFactionId === facEntry?.id ||
          factionManager.joinedFactionId === factionName
        ) {
          factionManager.joinedFactionId = null;
          factionManager.rank = 0;
          if (!keepVal) factionManager.tribute = 0;
        }
        if (factionName) {
          scenario.setFlag(`Rời khỏi ${factionName}`);
          scenario.removeFlag(`Gia nhập ${factionName}`);
        }
        if (faction && faction !== factionName) {
          scenario.setFlag(`Rời khỏi ${faction}`);
          scenario.removeFlag(`Gia nhập ${faction}`);
        }
        if (!factionManager.joinedFactionId) {
          scenario.removeFlag('Gia Nhập Môn Phái');
        }
      }
      syncDiscovery();
      notifyReact();
    },
    onFactionFame: (faction, delta, mode) => {
      const id = factionManager.getFaction(faction)?.id ?? faction;
      if (mode === 1) factionManager.fameByFaction[id] = delta;
      else factionManager.addFame(id, delta);
      notifyReact();
    },
    onFactionFunction: (faction) => {
      openFaction();
      showToast(`⛩ Mở giao diện môn phái: ${faction}`, 2200);
    },
    onFactionNpcProp: (node) => {
      if (!node.jobId || node.k !== 'Nhân vật chính quan hệ') return;
      const members = new Set<number>();
      for (const routes of Object.values(getCalendar().data.routes)) {
        for (const route of routes) if (route.job === node.jobId) members.add(route.uid);
      }
      for (const uid of members) {
        const npc = findNpcByUid(uid);
        if (npc) relations.addFavor(npc.id, node.v ?? 0);
      }
      refreshRelations();
    },
    onFactionUniqueDead: (faction) => {
      factionManager.destroyFaction(faction);
      notifyReact();
    },
  };
}
