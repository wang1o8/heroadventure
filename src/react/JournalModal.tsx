import { useMemo, useState } from 'react';
import type { BountyDef, VideoCutsceneDef } from '../core/gameCatalogs';
import type { QuestDef } from '../core/playerState';
import type { ScenarioVM } from '../story/scenarioVM';
import type { MainStoryCategoryId, StoryEngine } from '../story/storyEngine';

interface JournalModalProps {
  goals: import('../story/storyEngine').StoryTrackerGoal[];
  onPinsChanged: () => void;
  scenario: ScenarioVM;
  storyEngine: StoryEngine;
  currentMapId: string;
  isAdmin: boolean;
  videos: VideoCutsceneDef[];
  quests: QuestDef[];
  bounties: BountyDef[];
  completedBounties: Set<string>;
  isQuestAccepted: (id: string) => boolean;
  onAcceptQuest: (id: string) => void;
  isQuestReady: (q: QuestDef) => boolean;
  isQuestClaimed: (id: string) => boolean;
  getItemName: (id: string) => string | undefined;
  /** @deprecated Unused; kept optional until GameShell call site cleanup */
  locate?: (id: string) => string | undefined;
  onClaimQuest: (id: string) => void;
  /** @deprecated Unused; kept optional until GameShell call site cleanup */
  onCompleteBounty?: (b: BountyDef) => void;
  /** @deprecated Unused; kept optional until GameShell call site cleanup */
  onTravel?: (mapId: string) => void;
  /** @deprecated Unused; kept optional until GameShell call site cleanup */
  onStartBattle?: (encounterId: string) => void;
  /** @deprecated Unused; kept optional until GameShell call site cleanup */
  onPlayStoryGraph?: (storyId: string) => void;
  onPlayVideo: (video: VideoCutsceneDef) => void;
  onClose: () => void;
}

type NoteTab = 'chapters' | 'active' | 'quests' | 'bounty' | 'hearsay' | 'videos' | 'admin';

export function JournalModal({
  goals, onPinsChanged,
  scenario,
  storyEngine,
  currentMapId,
  isAdmin,
  videos,
  quests,
  bounties,
  completedBounties,
  isQuestAccepted, onAcceptQuest,
  isQuestReady,
  isQuestClaimed,
  getItemName,
  onClaimQuest,
  onPlayVideo,
  onClose,
}: JournalModalProps) {
  const categories = useMemo(() => storyEngine.getCategories(), [storyEngine]);
  const [tab, setTab] = useState<NoteTab>('active');
  const pins = storyEngine.pinnedGoals(goals);
  const [selectedCategoryId, setSelectedCategoryId] = useState<MainStoryCategoryId>(
    categories[0]?.id ?? 'main_court',
  );
  const categoryChapters = useMemo(
    () => storyEngine.getChaptersByCategory(selectedCategoryId),
    [storyEngine, selectedCategoryId],
  );
  const [selectedChapterId, setSelectedChapterId] = useState<string>(
    categoryChapters[0]?.id ?? 'main_court',
  );

  const [showOffers, setShowOffers] = useState(false);
  const [selectedQuestId, setSelectedQuestId] = useState('');
  const [selectedBountyId, setSelectedBountyId] = useState(bounties[0]?.id ?? '');
  const [adminQuery, setAdminQuery] = useState('');

  const totalStoriesCount = storyEngine.index?.totalMasterStories ?? 2113;
  const totalScenariosCount = storyEngine.index?.totalScenarioGraphs ?? 17850;
  const totalLinesCount = storyEngine.index?.totalDialogueLines ?? 58975;

  const primaryGoal = useMemo(
    () => storyEngine.getPrimaryTracker(scenario.flags),
    [storyEngine, scenario.flags],
  );
  const mapEvents = useMemo(
    () => storyEngine.getProgressiveMapEvents(currentMapId).filter(e => storyEngine.isTrackedStory(e.id)),
    [storyEngine, currentMapId],
  );
  const completedCount = storyEngine.completedStories.size;

  const activeCategory =
    categories.find((c) => c.id === selectedCategoryId) ?? categories[0];
  const selectedChapter =
    categoryChapters.find((c) => c.id === selectedChapterId) ?? categoryChapters[0];
  const selectedChapterProgress = selectedChapter
    ? storyEngine.getChapterProgress(selectedChapter.id)
    : null;

  const visibleVideos = useMemo(() => {
    if (isAdmin) return videos;
    const watched = videos.filter((v) => storyEngine.watchedVideos.has(v.id));
    return watched.length > 0 ? watched : videos.filter((v) => v.id === 'AfterCreatePlayer');
  }, [videos, isAdmin, storyEngine]);

  const adminStories = useMemo(
    () => (isAdmin ? storyEngine.searchStories(adminQuery, 80) : []),
    [isAdmin, storyEngine, adminQuery],
  );

  const activeQuests = quests.filter(q => isQuestAccepted(q.id));
  const offeredQuests = quests.filter(q => !isQuestClaimed(q.id) && !isQuestAccepted(q.id));
  const archivedQuests = quests.filter((q) => isQuestClaimed(q.id));
  const openBounties = bounties.filter((b) => !completedBounties.has(b.id));
  const doneBounties = bounties.filter((b) => completedBounties.has(b.id));

  const selectedQuest = (showOffers ? quests : [...activeQuests, ...archivedQuests]).find(q => q.id === selectedQuestId)
    ?? activeQuests[0] ?? (showOffers ? offeredQuests[0] : undefined) ?? archivedQuests[0];
  const selectedBounty = bounties.find((b) => b.id === selectedBountyId) ?? openBounties[0] ?? bounties[0];

  const tabs: Array<[NoteTab, string]> = [
    ['chapters', '6 Mảng Chương Tuyến'],
    ['active', 'Đang theo dõi'],
    ['quests', 'Nhiệm vụ'],
    ['bounty', 'Treo thưởng'],
    ['hearsay', `Tin đồn (${storyEngine.hearsayLogs.length + storyEngine.newsLogs.length})`],
    ['videos', `Cắt cảnh (${visibleVideos.length}/${videos.length})`],
  ];
  if (isAdmin) tabs.push(['admin', `👑 Kho ${totalStoriesCount.toLocaleString('vi')}`]);

  return (
    <div className="modal-backdrop panel-journal" onClick={onClose}>
      <div className="r-panel-card orig-menu-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Ký Sự Giang Hồ · Tuyến Truyện Tuyến Tính 6 Mảng</h2>
            <p className="modal-sub">
              Mục tiêu chính: <strong>{storyEngine.isTrackedStory(primaryGoal.storyId) ? primaryGoal.groupName : 'Chưa nhận'}</strong> · Hoàn thành {completedCount}/{totalStoriesCount.toLocaleString('vi')} sự kiện · Ghi chép: {storyEngine.journalLogs.length}
              {isAdmin ? ` · 👑 Admin mở toàn bộ ${storyEngine.getAllChapters().length} chương & ${videos.length} Video` : ''}
            </p>
          </div>
          <button className="btn btn-icon" onClick={onClose} aria-label="Đóng">×</button>
        </div>

        <div className="orig-split-book">
          <aside className="r-box orig-book-left">
            <div className="orig-note-toggles">
              {tabs.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`orig-note-toggle ${tab === id ? 'active' : ''}`}
                  onClick={() => setTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="orig-book-list">
              {tab === 'chapters' && (
                <>
                  <div style={{ display: 'grid', gap: 4, marginBottom: 8 }}>
                    {categories.map((cat) => {
                      const chs = storyEngine.getChaptersByCategory(cat.id);
                      const totalCatStories = chs.reduce((s, c) => s + c.stories.length, 0);
                      const doneCatStories = chs.reduce(
                        (s, c) => s + storyEngine.getChapterProgress(c.id).completed,
                        0,
                      );
                      const isSel = cat.id === selectedCategoryId;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          className={`orig-book-row ${isSel ? 'active' : ''}`}
                          onClick={() => {
                            setSelectedCategoryId(cat.id);
                            const nextList = storyEngine.getChaptersByCategory(cat.id);
                            if (nextList[0]) setSelectedChapterId(nextList[0].id);
                          }}
                        >
                          <strong>{cat.title}</strong>
                          <small>{chs.length} chương · {doneCatStories}/{totalCatStories} sự kiện</small>
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ borderTop: '1px solid #634d31', paddingTop: 8 }}>
                    <small className="r-muted" style={{ display: 'block', padding: '0 4px 6px' }}>
                      Chương thuộc mảng đang chọn ({categoryChapters.length}):
                    </small>
                    {categoryChapters.map((ch) => {
                      const prog = storyEngine.getChapterProgress(ch.id);
                      const active = selectedChapter?.id === ch.id;
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          className={`orig-book-row ${active ? 'active' : ''} ${prog.percent === 100 ? 'done' : ''}`}
                          onClick={() => setSelectedChapterId(ch.id)}
                        >
                          <strong>
                            {prog.percent === 100 ? '✓ ' : `${ch.order}. `}{ch.title}
                            {ch.dlcRequired ? ` [${ch.dlcRequired.toUpperCase()}]` : ''}
                          </strong>
                          <small>{prog.completed}/{prog.total} sự kiện ({prog.percent}%)</small>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {tab === 'active' && (
                <>
                  <div className="pin-summary">Đã ghim {pins.length}/3
                  <button className="btn btn-sm" onClick={() => {storyEngine.automaticGoals();onPinsChanged();}}>Tự động</button>
                </div>
                {pins.length === 3 && <small>Bỏ ghim một mục để theo dõi nhiệm vụ khác.</small>}
                {goals.map(goal => {
                  const pinned = pins.some(p => p.storyId === goal.storyId);
                  return <button type="button" key={goal.storyId} aria-pressed={pinned}
                    className={'orig-book-row quest-pin' + (pinned ? ' active' : '')}
                    disabled={!pinned && pins.length >= 3}
                    onClick={() => {storyEngine.toggleGoal(goal.storyId,goals);onPinsChanged();}}>
                    <strong>{pinned ? '★' : '☆'} {goal.title}</strong>
                    <small>{goal.groupName} · {pinned ? 'Bỏ ghim' : 'Ghim'}</small>
                    <small>{goal.hint}</small>
                  </button>;
                })}
                </>
              )}

              {tab === 'hearsay' && (
                <>
                  {storyEngine.newsLogs.map((n, idx) => (
                    <div key={`news-${idx}`} className="orig-book-row">
                      <strong>📰 Báo Giang Hồ</strong>
                      <small>{n.text} · Ngày {n.day}</small>
                    </div>
                  ))}
                  {storyEngine.hearsayLogs.map((h, idx) => (
                    <div key={`hs-${idx}`} className="orig-book-row">
                      <strong>💬 Tin Đồn</strong>
                      <small>{h.text} · Ngày {h.day}</small>
                    </div>
                  ))}
                  {storyEngine.newsLogs.length === 0 && storyEngine.hearsayLogs.length === 0 && (
                    <p className="r-muted" style={{ padding: 12 }}>
                      Chưa ghi nhận tin đồn hay báo giang hồ nào.
                    </p>
                  )}
                </>
              )}

              {tab === 'videos' && visibleVideos.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className="orig-book-row"
                  onClick={() => {
                    onClose();
                    onPlayVideo(v);
                  }}
                >
                  <strong>🎬 {v.title}</strong>
                  <small>{v.trigger?.startsWith('intro') ? 'Cắt cảnh mở đầu' : `Thành trì · ${v.time === 'night' ? 'Ban đêm' : 'Ban ngày'}`}</small>
                </button>
              ))}

              {tab === 'quests' && (
                <>
                  {activeQuests.map((q) => {
                    const ready = isQuestReady(q);
                    const active = selectedQuest?.id === q.id;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        className={`orig-book-row ${active ? 'active' : ''} ${ready ? 'ready' : ''}`}
                        onClick={() => setSelectedQuestId(q.id)}
                      >
                        <strong>{q.title}</strong>
                        <small>{ready ? '★ Có thể nhận thưởng' : 'Đang thực hiện'}</small>
                      </button>
                    );
                  })}
                  {offeredQuests.length > 0 && (
                    <button type="button" className="orig-book-row" aria-expanded={showOffers}
                      onClick={() => setShowOffers(!showOffers)}>
                      <strong>{showOffers ? 'Ẩn nhiệm vụ chưa nhận' : 'Xem nhiệm vụ chưa nhận'} ({offeredQuests.length})</strong>
                    </button>
                  )}
                  {showOffers && offeredQuests.map(q => (
                    <button key={q.id} type="button"
                      className={`orig-book-row ${selectedQuest?.id === q.id ? 'active' : ''}`}
                      onClick={() => setSelectedQuestId(q.id)}>
                      <strong>{q.title}</strong>
                      <small>Chưa nhận</small>
                    </button>
                  ))}
                  {archivedQuests.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      className={`orig-book-row done ${selectedQuest?.id === q.id ? 'active' : ''}`}
                      onClick={() => setSelectedQuestId(q.id)}
                    >
                      <strong>✓ {q.title}</strong>
                      <small>Đã hoàn thành</small>
                    </button>
                  ))}
                </>
              )}

              {tab === 'bounty' && (
                <>
                  {openBounties.map((b) => {
                    const active = selectedBounty?.id === b.id;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        className={`orig-book-row ${active ? 'active' : ''}`}
                        onClick={() => setSelectedBountyId(b.id)}
                      >
                        <strong>{b.title}</strong>
                        <small>+{b.rewardSilver} Bạc · +{b.rewardFame} Danh vọng</small>
                      </button>
                    );
                  })}
                  {doneBounties.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      className={`orig-book-row done ${selectedBounty?.id === b.id ? 'active' : ''}`}
                      onClick={() => setSelectedBountyId(b.id)}
                    >
                      <strong>✓ {b.title}</strong>
                      <small>Đã hoàn thành</small>
                    </button>
                  ))}
                </>
              )}

              {tab === 'admin' && isAdmin && (
                <div style={{ padding: 10 }}>
                  <p className="r-muted" style={{ fontSize: 12 }}>
                    👑 <strong>Kho lưu trữ Admin</strong>: toàn bộ {totalStoriesCount.toLocaleString('vi')} tuyến cốt truyện và {totalScenariosCount.toLocaleString('vi')} sự kiện thoại gốc.
                  </p>
                </div>
              )}
            </div>

            <div className="orig-note-footer">
              {isAdmin
                ? `👑 Admin: Toàn quyền mở ${totalStoriesCount.toLocaleString('vi')} tuyến cốt truyện`
                : 'Cốt truyện gốc tuyến tính chia 6 mảng — mở khóa dần theo bước chân hành tẩu!'}
            </div>
          </aside>

          <section className="orig-book-right">
            {tab === 'chapters' && selectedChapter && (
              <>
                <div className="orig-right-banner">
                  {activeCategory?.title ?? 'Chương Truyện'} · {selectedChapter.title}
                </div>
                <div className="orig-book-scroll">
                  <div className="r-box" style={{ marginBottom: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <div>
                        <h3 style={{ margin: 0, border: 0, padding: 0 }}>{selectedChapter.title}</h3>
                        <p className="r-muted" style={{ margin: '4px 0 0', fontSize: 12.5 }}>
                          {activeCategory?.desc}
                        </p>
                      </div>
                      {selectedChapterProgress && (
                        <span className="r-tag">
                          Tiến độ: {selectedChapterProgress.completed}/{selectedChapterProgress.total} ({selectedChapterProgress.percent}%)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="r-stack">
                    {selectedChapter.stories.map((sid, idx) => {
                      const done = storyEngine.completedStories.has(sid);
                      const closedOrFailed =
                        storyEngine.closedStories.has(sid) ||
                        storyEngine.timedOutStories.has(sid) ||
                        storyEngine.failedStories.has(sid);
                      const isActive = storyEngine.isTrackedStory(sid) && !done && !closedOrFailed;
                      const isNext = !closedOrFailed && selectedChapterProgress?.nextStoryId === sid;
                      const canPlay = isAdmin || done || isActive || isNext;
                      const title = storyEngine.getStoryTitle(sid);

                      return (
                        <div
                          key={sid}
                          className={`r-row-card ${done ? 'done' : ''}`}
                          style={!canPlay ? { opacity: 0.68 } : undefined}
                        >
                          <div>
                            <strong>
                              {done ? '✓ ' : closedOrFailed ? '✕ ' : isNext ? '★ ' : canPlay ? '○ ' : '🔒 '}
                              {idx + 1}. {title}
                            </strong>
                            <div className="r-muted" style={{ fontSize: 12 }}>
                              {done
                                ? ' · Đã hoàn thành'
                                : closedOrFailed
                                  ? ' · Đã kết thúc / quá hạn'
                                  : isNext
                                    ? ' · Sự kiện kế tiếp trong chương'
                                    : isActive
                                      ? ' · Đang diễn tiến'
                                      : ' · Chưa mở khóa'}
                            </div>
                          </div>
                          <span className="r-tag">
                            {done ? '✓ Hoàn tất' : closedOrFailed ? 'Đã đóng' : isNext ? '★ Kế tiếp' : isActive ? 'Đang mở' : '🔒 Khóa'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {tab === 'active' && (
              <>
                <div className="orig-right-banner">{storyEngine.isTrackedStory(primaryGoal.storyId) ? primaryGoal.title : 'Nhiệm vụ đã nhận'}</div>
                <div className="orig-book-scroll">
                  {storyEngine.isTrackedStory(primaryGoal.storyId) && (<div className="r-box" style={{ marginBottom: 12 }}>
                    <h3>Mục tiêu chính tuyến hiện tại</h3>
                    <p className="orig-story-summary" style={{ marginBottom: 10 }}>{primaryGoal.hint}</p>
                    <p className="r-muted" style={{ fontSize: 12.5 }}>
                      {primaryGoal.mapId && primaryGoal.mapId !== currentMapId
                        ? `📍 Hãy di chuyển tới cảnh #${primaryGoal.mapId} (đi bộ hoặc thuê xe ngựa tại Dịch Trạm) để gặp gỡ nhân vật liên quan.`
                        : '📍 Bạn đang ở đúng khu vực — hãy tiến lại gần NPC hoặc vật thể mục tiêu trên bản đồ để tương tác.'}
                    </p>
                  </div>)}

                  {storyEngine.journalLogs.length > 0 && (
                    <div className="r-box" style={{ marginBottom: 12 }}>
                      <h3>Ghi chép đầu mối gần đây ({storyEngine.journalLogs.length})</h3>
                      <div className="r-stack">
                        {storyEngine.journalLogs.slice(0, 12).map((log, i) => (
                          <div key={i} className="r-row-card">
                            <div>
                              <strong>✦ {log.title && log.title !== log.storyId ? log.title : storyEngine.getStoryTitle(log.storyId)}</strong>
                              <div className="r-muted" style={{ fontSize: 12 }}>{log.text} · Ngày {log.day}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {mapEvents.filter((e) => !e.done).length > 0 && (
                    <div className="r-box">
                      <h3>Sự kiện đang mở tại bản đồ hiện tại (#{currentMapId})</h3>
                      <div className="r-stack">
                        {mapEvents.filter((e) => !e.done).map((ev) => (
                          <div key={ev.id} className="r-row-card">
                            <div>
                              <strong>★ {ev.title}</strong>
                              <div className="r-muted" style={{ fontSize: 12 }}>{ev.groupName} · Tiến lại gần NPC/điểm kích hoạt trên bản đồ</div>
                            </div>
                            <span className="r-tag">Tại cảnh</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {tab === 'hearsay' && (
              <>
                <div className="orig-right-banner">Tin Đồn & Giang Hồ Thời Báo</div>
                <div className="orig-book-scroll">
                  <div className="r-stack">
                    {storyEngine.newsLogs.map((n, idx) => (
                      <div key={`n-${idx}`} className="r-row-card">
                        <div>
                          <strong>📰 Tin tức giang hồ (Ngày {n.day})</strong>
                          <div className="r-muted" style={{ fontSize: 13 }}>{n.text}</div>
                        </div>
                      </div>
                    ))}
                    {storyEngine.hearsayLogs.map((h, idx) => (
                      <div key={`h-${idx}`} className="r-row-card">
                        <div>
                          <strong>💬 Lời đồn đại (Ngày {h.day})</strong>
                          <div className="r-muted" style={{ fontSize: 13 }}>{h.text}</div>
                        </div>
                      </div>
                    ))}
                    {storyEngine.newsLogs.length === 0 && storyEngine.hearsayLogs.length === 0 && (
                      <p className="r-muted">
                        Các manh mối vụ án và tin tức giang hồ thu thập trong hành trình sẽ được lưu tại đây.
                      </p>
                    )}
                  </div>
                </div>
              </>
            )}

            {tab === 'videos' && (
              <>
                <div className="orig-right-banner">
                  Rạp Cắt Cảnh ({visibleVideos.length}/{videos.length} đã mở khóa)
                </div>
                <div className="orig-book-scroll">
                  <div className="book-grid">
                    {visibleVideos.map((v) => (
                      <section key={v.id} className="r-box video-card-item">
                        <div className="r-row-title">
                          <h3>🎬 {v.title}</h3>
                          <span className="r-tag">{v.trigger?.startsWith('intro') ? 'Mở đầu' : v.time === 'night' ? 'Ban đêm' : 'Ban ngày'}</span>
                        </div>
                        <p className="r-muted" style={{ fontSize: 12, margin: '6px 0 10px' }}>
                          {v.cues && v.cues.length > 0 ? `✓ Có ${v.cues.length} câu phụ đề tiếng Việt chuẩn gốc` : `Cắt cảnh #${v.id}`}
                        </p>
                        <button
                          className="btn btn-sm btn-accent"
                          onClick={() => {
                            onClose();
                            onPlayVideo(v);
                          }}
                        >
                          ▶ Phát Full Màn Hình
                        </button>
                      </section>
                    ))}
                  </div>
                  {!isAdmin && visibleVideos.length < videos.length && (
                    <p className="r-muted" style={{ marginTop: 12, fontSize: 12 }}>
                      🔒 Các cắt cảnh đại thành còn lại sẽ tự động mở khóa khi bạn lần đầu đặt chân tới Sở Tương, Đại Lương, Lâm An, Viêm Thành & Hoàng Mộc Cảng!
                    </p>
                  )}
                </div>
              </>
            )}

            {tab === 'admin' && isAdmin && (
              <>
                <div className="orig-right-banner">
                  👑 Kho Lưu Trữ Admin · {totalStoriesCount.toLocaleString('vi')} Tuyến Cốt Truyện ({totalLinesCount.toLocaleString('vi')} Thoại)
                </div>
                <div className="orig-book-scroll">
                  <div className="rel-tools" style={{ marginBottom: 10 }}>
                    <input
                      className="orig-search-input"
                      style={{ flex: 1 }}
                      placeholder="Tìm mã tuyến (Role1-1, M1301, M1100, M20200, DLC...) hoặc tên..."
                      value={adminQuery}
                      onChange={(e) => setAdminQuery(e.target.value)}
                    />
                  </div>
                  <div className="r-stack">
                    {adminStories.map((st) => (
                      <div key={st.id} className={`r-row-card ${st.done ? 'done' : ''}`}>
                        <div>
                          <strong>{st.done ? '✓ ' : '★ '}{st.title}</strong>
                          <div className="r-muted" style={{ fontSize: 12 }}>
                            {st.groupName}
                          </div>
                        </div>
                        <span className="r-tag">{st.done ? 'Đã xong' : 'Chưa xong'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {tab === 'quests' && selectedQuest && (
              <>
                <div className="orig-right-banner">{selectedQuest.title}</div>
                <div className="orig-book-scroll">
                  <p className="orig-story-summary">{selectedQuest.desc}</p>
                  <div className="r-box" style={{ marginBottom: 12 }}>
                    <h3>Phần thưởng nhiệm vụ</h3>
                    <div className="orig-bonus-pills">
                      <span className="pill">+{selectedQuest.rewardExp} EXP</span>
                      <span className="pill">+{selectedQuest.rewardSilver} Bạc</span>
                      {selectedQuest.rewardItemId && (
                        <span className="pill">🎁 {getItemName(selectedQuest.rewardItemId) ?? selectedQuest.rewardItemId}</span>
                      )}
                    </div>
                  </div>
                  {isQuestClaimed(selectedQuest.id) ? (
                    <span className="r-tag">✓ Đã nhận thưởng hoàn tất</span>
                  ) : !isQuestAccepted(selectedQuest.id) ? (
                    <button className="btn btn-accent" onClick={() => onAcceptQuest(selectedQuest.id)}>
                      Nhận nhiệm vụ
                    </button>
                  ) : isQuestReady(selectedQuest) ? (
                    <button className="btn btn-accent" onClick={() => onClaimQuest(selectedQuest.id)}>
                      Nhận thưởng ngay
                    </button>
                  ) : (
                    <p className="r-muted">
                      Mục tiêu: {selectedQuest.condition.type === 'talk_npc' ? 'Trò chuyện cùng nhân vật liên quan.' : 'Đánh bại đối thủ liên quan khi giao chiến trên bản đồ.'}
                    </p>
                  )}
                </div>
              </>
            )}

            {tab === 'bounty' && selectedBounty && (
              <>
                <div className="orig-right-banner">{selectedBounty.title}</div>
                <div className="orig-book-scroll">
                  <div className="orig-setup-tags" style={{ marginBottom: 10 }}>
                    <span className={`r-tag rar-badge-${selectedBounty.rarity}`}>{selectedBounty.rank}</span>
                    <span className="r-tag">{selectedBounty.taskType === 'battle' ? 'Truy nã chiến đấu' : 'Giao nộp vật tư'}</span>
                  </div>
                  <p className="orig-story-summary">{selectedBounty.desc}</p>
                  <div className="r-box" style={{ marginBottom: 14 }}>
                    <h3>Thưởng bảng treo thưởng</h3>
                    <div className="orig-bonus-pills">
                      <span className="pill">💰 +{selectedBounty.rewardSilver} Bạc</span>
                      <span className="pill">✦ +{selectedBounty.rewardExp} EXP</span>
                      <span className="pill">★ +{selectedBounty.rewardFame} Danh vọng</span>
                    </div>
                  </div>
                  {completedBounties.has(selectedBounty.id) ? (
                    <span className="r-tag">✓ Đã hoàn thành treo thưởng này</span>
                  ) : (
                    <p className="r-muted">
                      📜 Hãy tới Bảng Treo Thưởng tại Nha Môn để tiếp nhận, theo dõi tiến độ hoặc giao nộp ủy thác trực tiếp.
                    </p>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
