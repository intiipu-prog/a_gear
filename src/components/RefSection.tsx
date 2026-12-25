import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Folder,
  FolderPlus,
  GripVertical,
  LayoutList,
  Library,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_REF_ITEMS,
  normalizeLegacyRefCategory,
  REF_STANDARD_GROUPS,
  syncBuiltInRefStandards,
} from '../data/defaultReferences';
import { RefItem, RefSubTab } from '../types/gear';
import { RefClassTable } from './RefClassTable';

interface RefSectionProps {
  items: RefItem[];
  refTab?: RefSubTab;
  onChangeRefTab?: (tab: RefSubTab) => void;
  highlightedId?: string | null;
  onAdd: (defaultCategory?: string) => void;
  onBulkAdd?: (newItems: RefItem[]) => void;
  onSyncBuiltInRefs?: (nextItems: RefItem[]) => void;
  onRenameGroup?: (oldGroup: string, newGroup: string) => void;
  onMigrateLegacyGroups?: (updates: Array<{ id: string; category: string }>) => void;
  onUpdate: (id: string, patch: Partial<RefItem>) => void;
  onDelete: (id: string) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  requireUnlock: (action: () => void, desc?: string) => void;
}

const LEGACY_CATEGORIES = new Set([
  '정밀도 규격',
  '스플라인 규격',
  '기초 치형',
  '강도·베벨 규격',
  '측정 공식',
]);

export const RefSection: React.FC<RefSectionProps> = ({
  items,
  refTab,
  onChangeRefTab,
  highlightedId,
  onAdd,
  onBulkAdd,
  onSyncBuiltInRefs,
  onRenameGroup,
  onMigrateLegacyGroups,
  onUpdate,
  onDelete,
  onReorder,
  requireUnlock,
}) => {
  const [internalTab, setInternalTab] = useState<RefSubTab>('class');
  const activeSubTab: RefSubTab = refTab ?? internalTab;
  const setSubTab = (tab: RefSubTab) => {
    if (onChangeRefTab) {
      onChangeRefTab(tab);
    } else {
      setInternalTab(tab);
    }
  };

  const [viewMode, setViewMode] = useState<'board' | 'tree'>('board');
  const [boardSelectedId, setBoardSelectedId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string>(() => highlightedId || items[0]?.id || '');
  const [activeGroupFilter, setActiveGroupFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [boardPage, setBoardPage] = useState<number>(1);
  const [boardPageSize, setBoardPageSize] = useState<number>(15);

  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // Add New Group inline bar
  const [addingGroup, setAddingGroup] = useState<boolean>(false);
  const [newGroupName, setNewGroupName] = useState<string>('');

  // Inline Rename Group state
  const [renamingGroup, setRenamingGroup] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState<string>('');

  // Custom group input mode in editor
  const [customGroupMode, setCustomGroupMode] = useState<boolean>(false);

  useEffect(() => {
    if (highlightedId) {
      setSubTab('standard');
      setSelectedId(highlightedId);
      setBoardSelectedId(highlightedId);
      const found = items.find((it) => it.id === highlightedId);
      if (found) {
        const grp = (found.category || '').trim() || '기타 규격';
        if (activeGroupFilter !== 'ALL' && activeGroupFilter !== grp) {
          setActiveGroupFilter('ALL');
        }
        setCollapsedGroups((prev) => ({ ...prev, [grp]: false }));
      }
    }
  }, [highlightedId, items]);

  useEffect(() => {
    setBoardPage(1);
  }, [activeGroupFilter, searchQuery, boardPageSize]);

  useEffect(() => {
    if (boardSelectedId && !items.some((it) => it.id === boardSelectedId)) {
      setBoardSelectedId(null);
    }
  }, [boardSelectedId, items]);

  // Global index map for drag & drop reordering
  const itemGlobalIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    items.forEach((it, idx) => map.set(it.id, idx));
    return map;
  }, [items]);

  const canonicalOrder = useMemo(() => REF_STANDARD_GROUPS.map((g) => g.id), []);

  const groupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    items.forEach((it) => {
      const grp = (it.category || '').trim() || '기타 규격';
      counts.set(grp, (counts.get(grp) || 0) + 1);
    });
    return counts;
  }, [items]);

  const orderedExistingGroups = useMemo(() => {
    const present = Array.from(groupCounts.keys());
    const ordered: string[] = [];
    canonicalOrder.forEach((g) => {
      if (groupCounts.has(g)) ordered.push(g);
    });
    present.forEach((g) => {
      if (!ordered.includes(g)) ordered.push(g);
    });
    return ordered;
  }, [groupCounts, canonicalOrder]);

  const allSelectableGroups = useMemo(() => {
    const list = [...canonicalOrder];
    orderedExistingGroups.forEach((g) => {
      if (!list.includes(g)) list.push(g);
    });
    return list;
  }, [canonicalOrder, orderedExistingGroups]);

  const builtInSync = useMemo(() => syncBuiltInRefStandards(items), [items]);

  const legacyGroupUpdates = useMemo(() => {
    return items
      .filter((it) => LEGACY_CATEGORIES.has((it.category || '').trim()))
      .map((it) => ({
        id: it.id,
        category: normalizeLegacyRefCategory(it.category, it.code),
      }));
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((it) => {
      const grp = (it.category || '').trim() || '기타 규격';
      if (activeGroupFilter !== 'ALL' && grp !== activeGroupFilter) return false;
      if (!q) return true;
      return (
        it.code.toLowerCase().includes(q) ||
        it.title.toLowerCase().includes(q) ||
        grp.toLowerCase().includes(q) ||
        it.content.toLowerCase().includes(q)
      );
    });
  }, [items, activeGroupFilter, searchQuery]);

  const groupedTree = useMemo(() => {
    const map = new Map<string, RefItem[]>();
    filteredItems.forEach((it) => {
      const grp = (it.category || '').trim() || '기타 규격';
      if (!map.has(grp)) map.set(grp, []);
      map.get(grp)!.push(it);
    });

    const groups: Array<{ name: string; description?: string; items: RefItem[] }> = [];
    const seen = new Set<string>();

    canonicalOrder.forEach((name) => {
      const arr = map.get(name);
      if (arr && arr.length > 0) {
        const meta = REF_STANDARD_GROUPS.find((g) => g.id === name);
        groups.push({ name, description: meta?.description, items: arr });
        seen.add(name);
      }
    });

    map.forEach((arr, name) => {
      if (!seen.has(name) && arr.length > 0) {
        groups.push({ name, items: arr });
      }
    });

    return groups;
  }, [filteredItems, canonicalOrder]);

  const activeTreeItem =
    filteredItems.find((it) => it.id === selectedId) ||
    items.find((it) => it.id === selectedId) ||
    filteredItems[0] ||
    items[0] ||
    null;

  const boardSelectedEntry = useMemo(() => {
    if (!boardSelectedId) return null;
    const idx = filteredItems.findIndex((it) => it.id === boardSelectedId);
    if (idx >= 0) {
      return {
        item: filteredItems[idx],
        globalIndex: itemGlobalIndexMap.get(filteredItems[idx].id) ?? idx,
        prevItem: idx > 0 ? filteredItems[idx - 1] : null,
        nextItem: idx < filteredItems.length - 1 ? filteredItems[idx + 1] : null,
      };
    }
    const fallback = items.find((it) => it.id === boardSelectedId);
    if (!fallback) return null;
    return {
      item: fallback,
      globalIndex: itemGlobalIndexMap.get(fallback.id) ?? 0,
      prevItem: null,
      nextItem: null,
    };
  }, [boardSelectedId, filteredItems, items, itemGlobalIndexMap]);

  const activeEditorItem = viewMode === 'board' ? boardSelectedEntry?.item ?? null : activeTreeItem;
  const activeEditorGroup = activeEditorItem
    ? (activeEditorItem.category || '').trim() || '기타 규격'
    : '';

  useEffect(() => {
    setCustomGroupMode(false);
  }, [activeEditorItem?.id]);

  const effectiveBoardPageSize =
    boardPageSize === 0 ? Math.max(1, filteredItems.length) : boardPageSize;
  const boardTotalPages = Math.max(1, Math.ceil(filteredItems.length / effectiveBoardPageSize));
  const safeBoardPage = Math.min(boardPage, boardTotalPages);
  const boardStartIdx = (safeBoardPage - 1) * effectiveBoardPageSize;
  const boardPageItems = filteredItems.slice(boardStartIdx, boardStartIdx + effectiveBoardPageSize);

  const toggleGroupCollapsed = (groupName: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupName]: !prev[groupName] }));
  };

  const handleImportBuiltIns = () => {
    if (!builtInSync.hasChanges) return;
    if (!onSyncBuiltInRefs && !onBulkAdd) return;
    requireUnlock(() => {
      if (onSyncBuiltInRefs) {
        const nextItems =
          legacyGroupUpdates.length > 0
            ? builtInSync.items.map((it) => {
                const legacy = legacyGroupUpdates.find((u) => u.id === it.id);
                return legacy ? { ...it, category: legacy.category } : it;
              })
            : builtInSync.items;
        onSyncBuiltInRefs(nextItems);
        if (!selectedId && nextItems[0]) {
          setSelectedId(nextItems[0].id);
        }
        return;
      }
      if (onMigrateLegacyGroups && legacyGroupUpdates.length > 0) {
        onMigrateLegacyGroups(legacyGroupUpdates);
      }
      const existingIds = new Set(items.map((it) => it.id));
      const addedOnly = builtInSync.items.filter((it) => !existingIds.has(it.id));
      if (onBulkAdd && addedOnly.length > 0) {
        onBulkAdd(addedOnly);
        if (addedOnly[0]) {
          setSelectedId(addedOnly[0].id);
        }
      }
    }, '최신 ISO·AGMA 기어 표준 레퍼런스를 동기화하려면 비밀번호를 입력하세요.');
  };

  const handleCreateGroupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newGroupName.trim().slice(0, 80);
    if (!cleaned) return;
    requireUnlock(() => {
      onAdd(cleaned);
      setActiveGroupFilter(cleaned);
      setCollapsedGroups((prev) => ({ ...prev, [cleaned]: false }));
      setNewGroupName('');
      setAddingGroup(false);
    }, '새 규격 그룹과 참조 항목을 추가하려면 비밀번호를 입력하세요.');
  };

  const handleCommitRenameGroup = (oldName: string) => {
    const trimmed = renameDraft.trim().slice(0, 80);
    if (!trimmed || trimmed === oldName || !onRenameGroup) {
      setRenamingGroup(null);
      return;
    }
    requireUnlock(() => {
      onRenameGroup(oldName, trimmed);
      if (activeGroupFilter === oldName) {
        setActiveGroupFilter(trimmed);
      }
      setRenamingGroup(null);
    }, '상위 규격 그룹 이름을 변경하려면 비밀번호를 입력하세요.');
  };

  const defaultAddCategory =
    activeGroupFilter !== 'ALL' ? activeGroupFilter : activeEditorGroup || 'ISO';

  const renderRefEditorFields = (item: RefItem) => {
    const itemGroup = (item.category || '').trim() || '기타 규격';
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          {/* Top-Level Standard Group Selector */}
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              규격 그룹
            </label>
            <div className="flex gap-1.5">
              <select
                value={
                  customGroupMode
                    ? '__custom__'
                    : allSelectableGroups.includes(itemGroup)
                    ? itemGroup
                    : '__custom__'
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__custom__') {
                    setCustomGroupMode(true);
                    return;
                  }
                  setCustomGroupMode(false);
                  requireUnlock(
                    () => onUpdate(item.id, { category: val }),
                    '상위 규격 그룹을 변경하려면 비밀번호를 입력하세요.'
                  );
                }}
                className={`${
                  customGroupMode ? 'w-5/12' : 'w-full'
                } px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400`}
              >
                {allSelectableGroups.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
                <option value="__custom__">+ 직접 입력...</option>
              </select>

              {customGroupMode && (
                <input
                  type="text"
                  maxLength={80}
                  value={item.category}
                  onChange={(e) => {
                    const val = e.target.value;
                    requireUnlock(
                      () => onUpdate(item.id, { category: val }),
                      '상위 그룹명을 수정하려면 비밀번호를 입력하세요.'
                    );
                  }}
                  placeholder="그룹명 입력"
                  autoFocus
                  className="w-7/12 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-400 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none"
                />
              )}
            </div>
          </div>

          {/* Standard Code */}
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              규격 코드
            </label>
            <input
              type="text"
              maxLength={100}
              value={item.code}
              onChange={(e) => {
                const val = e.target.value;
                requireUnlock(
                  () => onUpdate(item.id, { code: val }),
                  '규격 코드를 수정하려면 비밀번호를 입력하세요.'
                );
              }}
              className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400"
            />
          </div>

          {/* Title */}
          <div className="sm:col-span-6">
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              참조 제목
            </label>
            <input
              type="text"
              maxLength={200}
              value={item.title}
              onChange={(e) => {
                const val = e.target.value;
                requireUnlock(
                  () => onUpdate(item.id, { title: val }),
                  '제목을 수정하려면 비밀번호를 입력하세요.'
                );
              }}
              className="w-full px-2.5 py-1.5 text-xs sm:text-sm font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
            규격 상세 내용 및 공식
          </label>
          <textarea
            rows={16}
            value={item.content}
            onChange={(e) => {
              const val = e.target.value;
              requireUnlock(
                () => onUpdate(item.id, { content: val }),
                '내용을 수정하려면 비밀번호를 입력하세요.'
              );
            }}
            className="w-full p-3 text-xs sm:text-[13px] font-mono leading-relaxed bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-100 resize-y focus:outline-none focus:border-slate-400"
          />
        </div>
      </div>
    );
  };

  return (
    <section className="space-y-4">
      {/* Compact Header matching BASIC & MFG */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0 flex-1">
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0">
            REFERENCE
          </h1>

          {/* CLASS | STANDARD Switcher */}
          <div
            role="tablist"
            aria-label="REF 하위 분류"
            className="inline-flex items-center p-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeSubTab === 'class'}
              onClick={() => setSubTab('class')}
              style={activeSubTab === 'class' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeSubTab === 'class'
                  ? 'text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              CLASS
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeSubTab === 'standard'}
              onClick={() => setSubTab('standard')}
              style={activeSubTab === 'standard' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeSubTab === 'standard'
                  ? 'text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <span>STANDARD</span>
              <span className="font-mono-num text-[10.5px] opacity-80">{items.length}</span>
            </button>
          </div>

          {/* Group Filter Tabs inline to the right of title/switcher (STANDARD mode) */}
          {activeSubTab === 'standard' && items.length > 0 && (
            <div
              role="tablist"
              aria-label="상위 규격 그룹 필터"
              className="flex items-center gap-1 p-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto no-scrollbar max-w-full"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeGroupFilter === 'ALL'}
                onClick={() => {
                  setActiveGroupFilter('ALL');
                  setBoardSelectedId(null);
                }}
                style={activeGroupFilter === 'ALL' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeGroupFilter === 'ALL'
                    ? 'text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                전체 ({items.length})
              </button>
              {orderedExistingGroups.map((groupName) => {
                const count = groupCounts.get(groupName) || 0;
                const active = activeGroupFilter === groupName;
                return (
                  <button
                    key={groupName}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setActiveGroupFilter(groupName);
                      setBoardSelectedId(null);
                      setCollapsedGroups((prev) => ({ ...prev, [groupName]: false }));
                    }}
                    style={active ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {groupName} ({count})
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {activeSubTab === 'standard' && (
          <div className="flex flex-wrap items-center gap-2">
            {/* View Mode Toggle: 게시판 (Compact Board) | 트리 */}
            {items.length > 0 && (
              <div className="inline-flex items-center p-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode('board')}
                  style={viewMode === 'board' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    viewMode === 'board'
                      ? 'text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5 shrink-0" />
                  <span>게시판</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('tree')}
                  style={viewMode === 'tree' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    viewMode === 'tree'
                      ? 'text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <LayoutList className="w-3.5 h-3.5 shrink-0" />
                  <span>트리</span>
                </button>
              </div>
            )}

            {(onSyncBuiltInRefs || onBulkAdd) && builtInSync.hasChanges && (
              <button
                type="button"
                onClick={handleImportBuiltIns}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/50 cursor-pointer whitespace-nowrap"
                title="최신 ISO·AGMA·DIN·JIS/KS·ANSI 기어 표준 규격을 중복 없이 동기화합니다."
              >
                <Library className="w-3.5 h-3.5" />
                <span>
                  {builtInSync.addedCount > 0 && builtInSync.updatedCount > 0
                    ? `표준 동기화 (+${builtInSync.addedCount} · 갱신 ${builtInSync.updatedCount})`
                    : builtInSync.addedCount > 0
                    ? `표준 불러오기 (+${builtInSync.addedCount})`
                    : `표준 갱신 (${builtInSync.updatedCount})`}
                </span>
              </button>
            )}

            {onMigrateLegacyGroups && legacyGroupUpdates.length > 0 && !builtInSync.hasChanges && (
              <button
                type="button"
                onClick={() =>
                  requireUnlock(
                    () => onMigrateLegacyGroups(legacyGroupUpdates),
                    '기존 분류를 ISO/AGMA/DIN 상위 그룹으로 정리하려면 비밀번호를 입력하세요.'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 rounded-lg hover:bg-indigo-100 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>그룹 정리 ({legacyGroupUpdates.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setAddingGroup((v) => !v);
                setNewGroupName('');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <FolderPlus className="w-3.5 h-3.5 text-slate-500" />
              <span>그룹 추가</span>
            </button>

            <button
              type="button"
              onClick={() =>
                requireUnlock(
                  () => onAdd(defaultAddCategory),
                  '새 참조 규격을 추가하려면 비밀번호를 입력하세요.'
                )
              }
              style={{ backgroundColor: 'var(--agear-accent)' }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white rounded-lg hover:opacity-90 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>항목 추가</span>
            </button>
          </div>
        )}
      </div>

      {activeSubTab === 'class' ? (
        <RefClassTable />
      ) : (
        <>
          {/* Inline New Group Creator */}
          {addingGroup && (
            <form
              onSubmit={handleCreateGroupSubmit}
              className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
            >
              <FolderPlus className="w-4 h-4 text-slate-500 shrink-0" />
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                maxLength={80}
                autoFocus
                placeholder="새 규격 그룹명 입력 (예: 사내 표준, OEM 규격, VDI)"
                className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400"
              />
              <button
                type="submit"
                disabled={!newGroupName.trim()}
                style={{ backgroundColor: 'var(--agear-accent)' }}
                className="px-3 py-1.5 text-xs font-semibold text-white rounded-md disabled:opacity-40 cursor-pointer"
              >
                생성 + 첫 항목 추가
              </button>
              <button
                type="button"
                onClick={() => setAddingGroup(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="취소"
              >
                <X className="w-4 h-4" />
              </button>
            </form>
          )}

          {items.length === 0 ? (
            <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-10 text-center space-y-3 bg-white dark:bg-slate-900">
              <BookOpen className="w-7 h-7 mx-auto text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                등록된 참조 규격이 없습니다.
              </p>
              {onBulkAdd && (
                <button
                  type="button"
                  onClick={handleImportBuiltIns}
                  style={{ backgroundColor: 'var(--agear-accent)' }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer"
                >
                  <Library className="w-3.5 h-3.5" />
                  <span>기본 기어 표준 라이브러리 불러오기 ({DEFAULT_REF_ITEMS.length}건)</span>
                </button>
              )}
            </div>
          ) : viewMode === 'board' ? (
            /* Compact Bulletin Board Mode */
            boardSelectedEntry ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
                {/* Detail Top Bar */}
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => setBoardSelectedId(null)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>목록으로</span>
                    </button>
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {(boardSelectedEntry.item.category || '').trim() || '기타 규격'}
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="font-mono text-xs font-semibold text-[#1E3A5F] dark:text-sky-300 truncate">
                      {boardSelectedEntry.item.code}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {boardSelectedEntry.item.updatedAt && (
                      <span className="text-[11px] font-mono-num text-slate-400">
                        {boardSelectedEntry.item.updatedAt}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const idToDelete = boardSelectedEntry.item.id;
                        requireUnlock(() => {
                          onDelete(idToDelete);
                          setBoardSelectedId(null);
                        }, '선택한 참조 규격을 삭제하려면 비밀번호를 입력하세요.');
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-md hover:bg-rose-50 whitespace-nowrap cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>삭제</span>
                    </button>
                  </div>
                </div>

                {/* Detail Body */}
                <div className="p-4">{renderRefEditorFields(boardSelectedEntry.item)}</div>

                {/* Prev / List / Next Footer */}
                <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950/60 flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    disabled={!boardSelectedEntry.prevItem}
                    onClick={() =>
                      boardSelectedEntry.prevItem &&
                      setBoardSelectedId(boardSelectedEntry.prevItem.id)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 disabled:opacity-40 max-w-[42%] cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {boardSelectedEntry.prevItem
                        ? `${boardSelectedEntry.prevItem.code} · ${boardSelectedEntry.prevItem.title}`
                        : '이전 규격 없음'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBoardSelectedId(null)}
                    className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    전체 목록
                  </button>
                  <button
                    type="button"
                    disabled={!boardSelectedEntry.nextItem}
                    onClick={() =>
                      boardSelectedEntry.nextItem &&
                      setBoardSelectedId(boardSelectedEntry.nextItem.id)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 disabled:opacity-40 max-w-[42%] cursor-pointer"
                  >
                    <span className="truncate">
                      {boardSelectedEntry.nextItem
                        ? `${boardSelectedEntry.nextItem.code} · ${boardSelectedEntry.nextItem.title}`
                        : '다음 규격 없음'}
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
                {/* Compact Count & Search Toolbar */}
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {activeGroupFilter === 'ALL' ? '전체 규격' : activeGroupFilter}
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="font-mono-num">
                      총 <strong className="text-slate-800 dark:text-slate-200">{filteredItems.length}</strong>건
                    </span>
                  </div>

                  <div className="relative w-full sm:w-64 shrink-0">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="규격 코드, 제목, 공식 검색..."
                      className="w-full h-8 pl-8 pr-7 text-xs bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-950 focus:border-slate-400"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="검색어 지우기"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {filteredItems.length === 0 ? (
                  <div className="py-10 px-4 text-center space-y-2">
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      검색 조건에 일치하는 규격이 없습니다.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveGroupFilter('ALL');
                        setSearchQuery('');
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 cursor-pointer"
                    >
                      필터 초기화
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Desktop & Tablet Board Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full min-w-[720px] text-left border-collapse">
                        <thead>
                          <tr className="agear-sheet-thead text-[11px] font-semibold">
                            <th className="py-2.5 pl-4 pr-2 w-14 text-center whitespace-nowrap">No.</th>
                            <th className="py-2.5 px-3 w-[120px] whitespace-nowrap">분류</th>
                            <th className="py-2.5 px-3 w-[180px] whitespace-nowrap">규격 코드</th>
                            <th className="py-2.5 px-3 whitespace-nowrap">제목</th>
                            <th className="py-2.5 px-3 w-28 text-right whitespace-nowrap">수정일</th>
                            <th className="py-2.5 pl-2 pr-4 w-24 text-right whitespace-nowrap">보기</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                          {boardPageItems.map((item, idx) => {
                            const rowNum = boardStartIdx + idx + 1;
                            const grp = (item.category || '').trim() || '기타 규격';
                            const isHighlighted = highlightedId === item.id;
                            return (
                              <tr
                                key={item.id}
                                onClick={() => setBoardSelectedId(item.id)}
                                className={`transition-colors cursor-pointer ${
                                  isHighlighted
                                    ? 'bg-[#F4F7FA] dark:bg-slate-800/50'
                                    : 'hover:bg-[#F8FAFC] dark:hover:bg-slate-800/35'
                                }`}
                              >
                                <td className="py-2.5 pl-4 pr-2 text-center font-mono-num text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                  {rowNum}
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  <span className="text-[11.5px] font-medium text-slate-600 dark:text-slate-300">
                                    {grp}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  <span className="font-mono text-[11.5px] font-semibold text-[#1E3A5F] dark:text-sky-300">
                                    {item.code}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 min-w-[220px]">
                                  <span className="font-semibold text-[13px] text-slate-900 dark:text-slate-100 hover:underline line-clamp-1">
                                    {item.title || '제목 없음'}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono-num text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                  {item.updatedAt || '-'}
                                </td>
                                <td
                                  className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    onClick={() => setBoardSelectedId(item.id)}
                                    style={{ backgroundColor: 'var(--agear-accent)' }}
                                    className="px-2.5 py-1 text-[11px] font-semibold text-white rounded hover:opacity-90 whitespace-nowrap cursor-pointer"
                                  >
                                    열기
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Compact List */}
                    <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                      {boardPageItems.map((item, idx) => {
                        const rowNum = boardStartIdx + idx + 1;
                        const grp = (item.category || '').trim() || '기타 규격';
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setBoardSelectedId(item.id)}
                            className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-mono-num text-slate-400">#{rowNum}</span>
                                <span className="text-slate-500 dark:text-slate-400">{grp}</span>
                                <span className="font-mono font-semibold text-[#1E3A5F] dark:text-sky-300 truncate">
                                  {item.code}
                                </span>
                              </div>
                              <span className="font-mono-num text-slate-400 shrink-0">
                                {item.updatedAt || ''}
                              </span>
                            </div>
                            <div className="mt-1 text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-1">
                              {item.title || '제목 없음'}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Pagination Footer */}
                    <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                        <span className="font-mono-num">
                          {boardStartIdx + 1}–{Math.min(boardStartIdx + effectiveBoardPageSize, filteredItems.length)} / {filteredItems.length}
                        </span>
                        <select
                          value={boardPageSize}
                          onChange={(e) => setBoardPageSize(Number(e.target.value))}
                          className="px-2 py-1 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200"
                        >
                          <option value={15}>15개씩</option>
                          <option value={30}>30개씩</option>
                          <option value={0}>전체</option>
                        </select>
                      </div>

                      {boardTotalPages > 1 && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={safeBoardPage <= 1}
                            onClick={() => setBoardPage((p) => Math.max(1, p - 1))}
                            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 disabled:opacity-40 cursor-pointer"
                            aria-label="이전 페이지"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2 font-mono-num text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                            {safeBoardPage} / {boardTotalPages}
                          </span>
                          <button
                            type="button"
                            disabled={safeBoardPage >= boardTotalPages}
                            onClick={() => setBoardPage((p) => Math.min(boardTotalPages, p + 1))}
                            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 disabled:opacity-40 cursor-pointer"
                            aria-label="다음 페이지"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )
          ) : (
            /* Tree Mode (Drag-and-Drop Reorder & Inline Group Rename) */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Left Collapsible Grouped Tree */}
              <div className="lg:col-span-4 space-y-2 lg:max-h-[74vh] lg:overflow-y-auto lg:pr-1">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="규격 코드 · 제목 · 공식 검색..."
                    className="w-full pl-8 pr-7 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label="검색어 지우기"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {groupedTree.length === 0 ? (
                  <div className="p-6 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    검색 조건에 일치하는 규격이 없습니다.
                  </div>
                ) : (
                  groupedTree.map((group) => {
                    const isCollapsed = Boolean(collapsedGroups[group.name]) && !searchQuery.trim();
                    const isRenaming = renamingGroup === group.name;

                    return (
                      <div
                        key={group.name}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                      >
                        <div className="flex items-center justify-between gap-1.5 px-3 py-2 bg-slate-50/90 dark:bg-slate-950/70 border-b border-slate-200/80 dark:border-slate-800">
                          {isRenaming ? (
                            <div className="flex items-center gap-1 flex-1 min-w-0">
                              <input
                                type="text"
                                value={renameDraft}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleCommitRenameGroup(group.name);
                                  if (e.key === 'Escape') setRenamingGroup(null);
                                }}
                                maxLength={80}
                                autoFocus
                                className="flex-1 min-w-0 px-2 py-0.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-400 rounded text-slate-900 dark:text-slate-100 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleCommitRenameGroup(group.name)}
                                className="p-1 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded cursor-pointer"
                                title="그룹명 저장"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setRenamingGroup(null)}
                                className="p-1 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
                                title="취소"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => toggleGroupCollapsed(group.name)}
                                className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer group"
                              >
                                {isCollapsed ? (
                                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                )}
                                <Folder className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                                <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                                  {group.name}
                                </span>
                                <span className="text-[11px] font-mono-num text-slate-400 shrink-0">
                                  ({group.items.length})
                                </span>
                              </button>

                              <div className="flex items-center gap-0.5 shrink-0">
                                {onRenameGroup && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRenamingGroup(group.name);
                                      setRenameDraft(group.name);
                                    }}
                                    title="그룹명 변경"
                                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    requireUnlock(() => {
                                      onAdd(group.name);
                                      setCollapsedGroups((prev) => ({ ...prev, [group.name]: false }));
                                    }, `"${group.name}" 그룹에 새 규격을 추가하려면 비밀번호를 입력하세요.`)
                                  }
                                  title={`"${group.name}" 그룹에 규격 추가`}
                                  className="p-1 text-slate-400 hover:text-[#1E3A5F] dark:hover:text-sky-400 rounded cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>

                        {!isCollapsed && (
                          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                            {group.items.map((item) => {
                              const globalIdx = itemGlobalIndexMap.get(item.id) ?? -1;
                              const active = activeTreeItem?.id === item.id;
                              const isDragTarget =
                                dragOverIndex === globalIdx && dragIndex !== globalIdx;

                              return (
                                <div
                                  key={item.id}
                                  draggable={globalIdx >= 0}
                                  onDragStart={() => setDragIndex(globalIdx)}
                                  onDragOver={(e) => {
                                    e.preventDefault();
                                    setDragOverIndex(globalIdx);
                                  }}
                                  onDragLeave={() => setDragOverIndex(null)}
                                  onDrop={(e) => {
                                    e.preventDefault();
                                    if (
                                      dragIndex !== null &&
                                      globalIdx >= 0 &&
                                      dragIndex !== globalIdx
                                    ) {
                                      requireUnlock(
                                        () => onReorder(dragIndex, globalIdx),
                                        '참조 순서를 변경하려면 비밀번호를 입력하세요.'
                                      );
                                    }
                                    setDragIndex(null);
                                    setDragOverIndex(null);
                                  }}
                                  onDragEnd={() => {
                                    setDragIndex(null);
                                    setDragOverIndex(null);
                                  }}
                                  onClick={() => setSelectedId(item.id)}
                                  className={`flex items-start gap-2 px-3 py-2 transition-colors cursor-pointer ${
                                    isDragTarget
                                      ? 'ring-2 ring-inset ring-blue-500 bg-blue-50/40 dark:bg-blue-950/30'
                                      : active
                                      ? 'bg-[#1E3A5F] text-white'
                                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-800 dark:text-slate-100'
                                  }`}
                                >
                                  <GripVertical
                                    className={`hidden lg:block w-3.5 h-3.5 mt-0.5 shrink-0 cursor-grab ${
                                      active ? 'text-slate-300' : 'text-slate-300 dark:text-slate-600'
                                    }`}
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div
                                      className={`text-[11px] font-mono font-semibold truncate ${
                                        active ? 'text-sky-200' : 'text-[#1E3A5F] dark:text-sky-400'
                                      }`}
                                    >
                                      {item.code}
                                    </div>
                                    <div
                                      className={`text-xs font-medium mt-0.5 leading-snug line-clamp-1 ${
                                        active ? 'text-white' : 'text-slate-700 dark:text-slate-200'
                                      }`}
                                    >
                                      {item.title}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Right Editor Panel */}
              {activeTreeItem && (
                <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-1.5 text-xs min-w-0">
                      <Folder className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {(activeTreeItem.category || '').trim() || '기타 규격'}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600">/</span>
                      <span className="font-mono font-semibold text-[#1E3A5F] dark:text-sky-300 truncate">
                        {activeTreeItem.code}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {activeTreeItem.updatedAt && (
                        <span className="text-[11px] font-mono-num text-slate-400">
                          {activeTreeItem.updatedAt}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          requireUnlock(() => {
                            onDelete(activeTreeItem.id);
                            const remaining = items.filter((i) => i.id !== activeTreeItem.id);
                            setSelectedId(remaining[0]?.id || '');
                          }, '선택한 참조 규격을 삭제하려면 비밀번호를 입력하세요.');
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-md hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>삭제</span>
                      </button>
                    </div>
                  </div>
                  {renderRefEditorFields(activeTreeItem)}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
};
