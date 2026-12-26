import type { MasterStoryGraph, StoryCondition } from './storyEngine';

export function prepareForestOpening(shard: Record<string, MasterStoryGraph>): void {
  const forest = shard['Role1-1']?.nodes;
  if (forest?.n9?.ch && forest.n14?.ch && forest.n6?.nexts) {
    // Both requests for help precede the free-interaction hub.
    // The explicit approach buttons substitute for TalkToNpc in this hub only.
    const wait = forest.n6.nexts.map(key => {
      if (!['n9','n69'].includes(key)) return key;
      forest['talk' + key] = { ...forest[key] };
      return 'talk' + key;
    });
    // The forest starts at a different clock time in this build. Count
    // the opening five quarters from free play, even across midnight.
    forest.n31.conds = [
      { c: 'ForestWaitElapsed' },
      ...(forest.n31.conds ?? []).filter(c => c.c !== 'BetweenClockCondition'),
    ];
    forest.explore = { t: 'pass', nexts: wait };
    for (const key of ['n9','n69']) {
      forest[key].conds = forest[key].conds?.filter(c => c.c !== 'TalkToNpcCondition');
    }
    forest.n220.nx = 'chooseSide';
    forest.chooseSide = { t: 'pass', ch: [
      { l: 'Giúp Lạc Thiên Tuyết · Thần Bộ Môn', to: 'n26' },
      { l: 'Giúp Hoa Thanh Thanh · Yến Tử Ổ', to: 'n100' },
      { l: 'Không giúp bên nào, rời rừng', to: 'leaveForest' },
      { l: 'Khoan quyết định, tự do khám phá và chờ đợi', to: 'explore' },
    ] };
    forest.n6 = { t: 'pass', ch: [
      { l: 'Tự do đi lại trong rừng', to: 'explore' },
      { l: 'Đến bên Lạc Thiên Tuyết', to: 'n9', conds: [
        { c: 'NpcDeadCondition', npcId: 10084, neg: 1 }, ...(forest.n9.conds ?? [])] },
      { l: 'Đến bên Hoa Thanh Thanh', to: 'approachHua', conds: [
        { c: 'NpcDeadCondition', npcId: 10092, neg: 1 },
        { c: 'CheckStringCondition', tag: 'Role1-1_save_yanzi', neg: 1 }] },
      { l: 'Tiếp tục cùng Lạc Thiên Tuyết', to: 'n69', conds: forest.n69.conds },
      { l: 'Xem xét thần khám', to: 'n168', conds: [{ c: 'CheckStringCondition', tag: 'Role1-1 Sơ nữa thần Kham', neg: 1 }] },
      { l: 'Trở lại thần khám', to: 'revisitShrine', conds: [{ c: 'CheckStringCondition', tag: 'Role1-1 Sơ nữa thần Kham' }] },
      { l: 'Không giúp bên nào, rời rừng', to: 'leaveForest', conds: [
        { c: 'CheckStringCondition', tag: 'Role1-1_save_luo', neg: 1 },
        { c: 'CheckStringCondition', tag: 'Role1-1_save_yanzi', neg: 1 }] },
      { l: 'Đi về phía lối ra', to: 'n127' },
    ] };
    forest.leaveForest = { ...forest.n145, conds: [] };
    forest.revisitShrine = { ...forest.n192, conds: [] };
    for (const [key, uid, name] of [['n9',10084,'Lạc Thiên Tuyết'],['n14',10092,'Hoa Thanh Thanh']] as const) {
      const options = forest[key].ch!;
      const bound: StoryCondition = { c: 'HaveBuffCondition', npcId: uid, buffId: '35' };
      const release = 'release' + uid;
      forest[release] = { t: 'buff', uid, buffId: '35', state: 1, nx: 'n6' };
      options.unshift({ l: 'Chỉ cởi trói cho ' + name, to: release, conds: [bound] });
      const assist = options.find(c => c.l.startsWith('Cho nàng cởi trói'));
      if (assist) {
        forest[release + 'Help'] = { ...forest[release], nx: assist.to };
        assist.to = release + 'Help';
      }
    }
    forest.approachHua = { ...forest.n14, conds: [] };

  }
}
