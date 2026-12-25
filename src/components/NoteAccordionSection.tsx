import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Folder,
  FolderPlus,
  GripVertical,
  ImagePlus,
  LayoutList,
  Library,
  Plus,
  Presentation,
  Search,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { AppSettings, NoteItem } from '../types/gear';
import { BasicHtmlSlideEditor } from './BasicHtmlSlideEditor';
import { getNoteSlidePages } from '../utils/htmlSlideUtils';

const DEFAULT_GROUP_NAME = '기본 그룹';

interface NoteAccordionSectionProps {
  title: string;
  subtitle?: string;
  headerSlot?: React.ReactNode;
  items: NoteItem[];
  activeGroupFilter?: string;
  onChangeGroupFilter?: (group: string) => void;
  highlightedId?: string | null;
  enableHtmlSlides?: boolean;
  defaultBoardView?: boolean;
  settings?: AppSettings;
  onAdd: (groupName?: string) => void;
  onUpdate: (id: string, patch: Partial<NoteItem>) => void;
  onRenameGroup: (oldGroupName: string, newGroupName: string) => void;
  onDelete: (id: string) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onOpenImageModal: (itemId: string) => void;
  onExportItemPpt?: (item: NoteItem) => void;
  onExportItemPdf?: (item: NoteItem) => void;
  catalogSyncLabel?: string;
  onSyncCatalog?: () => void;
  isLocked?: boolean;
  requireUnlock: (action: () => void, desc?: string) => void;
}

const GroupTitleInput: React.FC<{
  value: string;
  onCommit: (nextName: string) => void;
}> = ({ value, onCommit }) => {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const commit = () => {
    const trimmed = draft.trim().slice(0, 100);
    if (!trimmed) {
      setDraft(value);
      return;
    }
    if (trimmed !== value) {
      onCommit(trimmed);
    }
  };

  return (
    <input
      type="text"
      value={draft}
      maxLength={100}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(value);
          e.currentTarget.blur();
        }
      }}
      aria-label="그룹명"
      title="클릭하여 그룹명 수정"
      className="min-w-[120px] max-w-[320px] text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 bg-transparent border border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 rounded px-2 py-0.5 focus:outline-none truncate"
    />
  );
};

export const NoteAccordionSection: React.FC<NoteAccordionSectionProps> = ({
  title,
  subtitle,
  headerSlot,
  items,
  activeGroupFilter,
  onChangeGroupFilter,
  highlightedId,
  enableHtmlSlides = false,
  defaultBoardView = false,
  settings,
  onAdd,
  onUpdate,
  onRenameGroup,
  onDelete,
  onReorder,
  onOpenImageModal,
  onExportItemPpt,
  onExportItemPdf,
  catalogSyncLabel,
  onSyncCatalog,
  isLocked = false,
  requireUnlock,
}) => {
  const [viewMode, setViewMode] = useState<'board' | 'accordion'>(
    defaultBoardView ? 'board' : 'accordion'
  );
  const [boardSelectedId, setBoardSelectedId] = useState<string | null>(null);
  const [internalGroupFilter, setInternalGroupFilter] = useState<string>('all');
  const boardGroupFilter = activeGroupFilter ?? internalGroupFilter;
  const setBoardGroupFilter = (next: string) => {
    setInternalGroupFilter(next);
    onChangeGroupFilter?.(next);
  };
  const [boardSearch, setBoardSearch] = useState('');
  const [boardPage, setBoardPage] = useState(1);
  const [boardPageSize, setBoardPageSize] = useState(15);

  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    if (!defaultBoardView && items[0]) init[items[0].id] = true;
    return init;
  });
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [addingGroup, setAddingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [dragArmedId, setDragArmedId] = useState<string | null>(null);

  const groupedSections = useMemo(() => {
    const map = new Map<string, Array<{ item: NoteItem; flatIndex: number }>>();
    items.forEach((item, flatIndex) => {
      const gName = (item.groupName || '').trim() || DEFAULT_GROUP_NAME;
      if (!map.has(gName)) map.set(gName, []);
      map.get(gName)!.push({ item, flatIndex });
    });
    return Array.from(map.entries()).map(([name, entries]) => ({
      name,
      entries,
    }));
  }, [items]);

  const groupNames = useMemo(
    () => groupedSections.map((g) => g.name),
    [groupedSections]
  );

  // Board filtered list
  const boardFilteredEntries = useMemo(() => {
    const q = boardSearch.trim().toLowerCase();
    return items
      .map((item, idx) => ({
        item,
        index: idx,
        groupName: (item.groupName || '').trim() || DEFAULT_GROUP_NAME,
      }))
      .filter(({ item, groupName }) => {
        if (boardGroupFilter !== 'all' && groupName !== boardGroupFilter) return false;
        if (!q) return true;
        return (
          (item.title || '').toLowerCase().includes(q) ||
          groupName.toLowerCase().includes(q) ||
          (item.content || '').toLowerCase().includes(q)
        );
      });
  }, [items, boardGroupFilter, boardSearch]);

  useEffect(() => {
    setBoardPage(1);
  }, [boardGroupFilter, boardSearch, boardPageSize]);

  useEffect(() => {
    if (activeGroupFilter !== undefined) {
      setBoardSelectedId(null);
    }
  }, [activeGroupFilter]);

  const visibleGroupedSections = useMemo(
    () =>
      boardGroupFilter === 'all'
        ? groupedSections
        : groupedSections.filter((g) => g.name === boardGroupFilter),
    [groupedSections, boardGroupFilter]
  );

  // Clear board selection if deleted
  useEffect(() => {
    if (boardSelectedId && !items.some((it) => it.id === boardSelectedId)) {
      setBoardSelectedId(null);
    }
  }, [boardSelectedId, items]);

  useEffect(() => {
    if (!highlightedId) return;
    setExpandedIds((prev) => ({ ...prev, [highlightedId]: true }));
    if (viewMode === 'board') {
      setBoardSelectedId(highlightedId);
    }
    const found = items.find((it) => it.id === highlightedId);
    if (found) {
      const gName = (found.groupName || '').trim() || DEFAULT_GROUP_NAME;
      setCollapsedGroups((prev) => ({ ...prev, [gName]: false }));
    }
  }, [highlightedId, items, viewMode]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleGroupCollapse = (groupName: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupName]: !prev[groupName] }));
  };

  const expandAll = (open: boolean) => {
    const nextNotes: Record<string, boolean> = {};
    items.forEach((it) => {
      nextNotes[it.id] = open;
    });
    setExpandedIds(nextNotes);
    const nextGroups: Record<string, boolean> = {};
    groupNames.forEach((g) => {
      nextGroups[g] = !open;
    });
    setCollapsedGroups(nextGroups);
  };

  const handleConfirmCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newGroupName.trim().slice(0, 100);
    const targetName = trimmed || `새 그룹 ${groupNames.length + 1}`;
    setCollapsedGroups((prev) => ({ ...prev, [targetName]: false }));
    onAdd(targetName);
    setNewGroupName('');
    setAddingGroup(false);
  };

  const boardSelectedEntry = useMemo(() => {
    if (!boardSelectedId) return null;
    const idx = boardFilteredEntries.findIndex((e) => e.item.id === boardSelectedId);
    if (idx >= 0) {
      return {
        entry: boardFilteredEntries[idx],
        prevEntry: idx > 0 ? boardFilteredEntries[idx - 1] : null,
        nextEntry: idx < boardFilteredEntries.length - 1 ? boardFilteredEntries[idx + 1] : null,
      };
    }
    const fallbackIdx = items.findIndex((it) => it.id === boardSelectedId);
    if (fallbackIdx < 0) return null;
    const it = items[fallbackIdx];
    return {
      entry: {
        item: it,
        index: fallbackIdx,
        groupName: (it.groupName || '').trim() || DEFAULT_GROUP_NAME,
      },
      prevEntry: null,
      nextEntry: null,
    };
  }, [boardSelectedId, boardFilteredEntries, items]);

  const effectiveBoardPageSize =
    boardPageSize === 0 ? Math.max(1, boardFilteredEntries.length) : boardPageSize;
  const boardTotalPages = Math.max(
    1,
    Math.ceil(boardFilteredEntries.length / effectiveBoardPageSize)
  );
  const safeBoardPage = Math.min(boardPage, boardTotalPages);
  const boardStartIdx = (safeBoardPage - 1) * effectiveBoardPageSize;
  const boardPageRows = boardFilteredEntries.slice(
    boardStartIdx,
    boardStartIdx + effectiveBoardPageSize
  );

  return (
    <section className="space-y-4">
      {/* Section Header: Title + Optional Slot + Group Filter Tabs + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0">
              {title}
            </h1>
            {headerSlot}
            {items.length > 0 && viewMode === 'board' && (
              <div className="flex items-center gap-1 p-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto no-scrollbar max-w-full">
                <button
                  type="button"
                  onClick={() => {
                    setBoardGroupFilter('all');
                    setBoardSelectedId(null);
                  }}
                  style={boardGroupFilter === 'all' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    boardGroupFilter === 'all'
                      ? 'text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  전체 ({items.length})
                </button>
                {groupedSections.map((g) => {
                  const active = boardGroupFilter === g.name;
                  return (
                    <button
                      key={g.name}
                      type="button"
                      onClick={() => {
                        setBoardGroupFilter(g.name);
                        setBoardSelectedId(null);
                      }}
                      style={active ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {g.name} ({g.entries.length})
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {subtitle?.trim() && (
            <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Toggle: 게시판 (Compact Board) | 그룹 (Accordion/Reorder) */}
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
                onClick={() => setViewMode('accordion')}
                style={viewMode === 'accordion' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === 'accordion'
                    ? 'text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <LayoutList className="w-3.5 h-3.5 shrink-0" />
                <span>그룹</span>
              </button>
            </div>
          )}

          {items.length > 0 && viewMode === 'accordion' && (
            <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden bg-white dark:bg-slate-900">
              <button
                type="button"
                onClick={() => expandAll(true)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                모두 펼치기
              </button>
              <span className="w-px h-4 bg-slate-200 dark:bg-slate-700" />
              <button
                type="button"
                onClick={() => expandAll(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                모두 접기
              </button>
            </div>
          )}

          {!isLocked && (
            <>
              {onSyncCatalog && catalogSyncLabel && (
                <button
                  type="button"
                  onClick={() =>
                    requireUnlock(
                      onSyncCatalog,
                      '기본 문서를 불러오려면 비밀번호를 입력하세요.'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Library className="w-3.5 h-3.5" />
                  <span>{catalogSyncLabel}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  requireUnlock(() => {
                    setNewGroupName('');
                    setAddingGroup(true);
                  }, '새 그룹을 추가하려면 비밀번호를 입력하세요.')
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>그룹 추가</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  requireUnlock(
                    () => onAdd(groupNames[groupNames.length - 1] || DEFAULT_GROUP_NAME),
                    '새 항목을 추가하려면 비밀번호를 입력하세요.'
                  )
                }
                style={{ backgroundColor: 'var(--agear-accent)' }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>항목 추가</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Inline New Group Bar */}
      {!isLocked && addingGroup && (
        <form
          onSubmit={handleConfirmCreateGroup}
          className="flex flex-wrap items-center gap-2 p-3 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-xl"
        >
          <FolderPlus className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <input
            type="text"
            autoFocus
            maxLength={100}
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            placeholder="새 그룹명을 입력하세요 (예: 기어 치형 기초, 가공 공정 기준)"
            className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-blue-200 dark:border-blue-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
          <button
            type="submit"
            style={{ backgroundColor: 'var(--agear-accent)' }}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white rounded-lg hover:opacity-90 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>그룹 생성</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAddingGroup(false);
              setNewGroupName('');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>취소</span>
          </button>
        </form>
      )}

      {/* Content Area: Empty State | Compact Bulletin Board View | Grouped Accordion View */}
      {items.length === 0 ? (
        <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-10 sm:p-12 text-center bg-slate-50/50 dark:bg-slate-900/40">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            등록된 항목이 없습니다.
          </p>
          {!isLocked && (
            <p className="text-xs text-slate-400 mt-1">
              상단 [+ 그룹 추가] 또는 [+ 항목 추가] 버튼을 눌러 새 문서를 생성하세요.
            </p>
          )}
        </div>
      ) : viewMode === 'board' ? (
        <div className="space-y-3">
          {/* Selected Post Detail Reader/Editor (when a board row is opened) */}
          {boardSelectedEntry ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
              {/* Post Top Bar */}
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => setBoardSelectedId(null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>목록으로</span>
                  </button>
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                    {boardSelectedEntry.entry.groupName}
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="font-mono-num text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                    #{String(boardSelectedEntry.entry.index + 1).padStart(2, '0')} · {boardSelectedEntry.entry.item.updatedAt}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {enableHtmlSlides && onExportItemPpt && (
                    <button
                      type="button"
                      onClick={() => onExportItemPpt(boardSelectedEntry.entry.item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-orange-700 dark:text-orange-300 bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800 rounded-md hover:bg-orange-100 whitespace-nowrap cursor-pointer"
                    >
                      <Presentation className="w-3 h-3" />
                      <span>PPT</span>
                    </button>
                  )}
                  {enableHtmlSlides && onExportItemPdf && (
                    <button
                      type="button"
                      onClick={() => onExportItemPdf(boardSelectedEntry.entry.item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-md hover:bg-rose-100 whitespace-nowrap cursor-pointer"
                    >
                      <FileText className="w-3 h-3" />
                      <span>PDF</span>
                    </button>
                  )}
                  {!isLocked && (
                    <button
                      type="button"
                      onClick={() =>
                        requireUnlock(
                          () => {
                            onDelete(boardSelectedEntry.entry.item.id);
                            setBoardSelectedId(null);
                          },
                          '항목을 삭제하려면 비밀번호를 입력하세요.'
                        )
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-md hover:bg-rose-50 whitespace-nowrap cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>삭제</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Post Title & Group Bar */}
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex-1 min-w-[200px]">
                  {isLocked ? (
                    <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-50">
                      {boardSelectedEntry.entry.item.title || '제목 없음'}
                    </h2>
                  ) : (
                    <input
                      type="text"
                      value={boardSelectedEntry.entry.item.title}
                      onChange={(e) => {
                        const val = e.target.value;
                        requireUnlock(
                          () => onUpdate(boardSelectedEntry.entry.item.id, { title: val }),
                          '제목을 수정하려면 비밀번호를 입력하세요.'
                        );
                      }}
                      placeholder="항목 제목을 입력하세요"
                      className="w-full text-base sm:text-lg font-bold text-slate-900 dark:text-slate-50 bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-slate-400 focus:bg-slate-50 dark:focus:bg-slate-950 rounded px-2 py-1 focus:outline-none"
                    />
                  )}
                </div>

                {!isLocked && groupNames.length > 1 && (
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">분류:</span>
                    <select
                      value={boardSelectedEntry.entry.groupName}
                      onChange={(e) => {
                        const nextGroup = e.target.value;
                        requireUnlock(
                          () => onUpdate(boardSelectedEntry.entry.item.id, { groupName: nextGroup }),
                          '항목의 그룹을 이동하려면 비밀번호를 입력하세요.'
                        );
                      }}
                      className="px-2.5 py-1 text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100"
                    >
                      {groupNames.map((gn) => (
                        <option key={gn} value={gn}>
                          {gn}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Post Body */}
              <div className="p-3 sm:p-4">
                {enableHtmlSlides ? (
                  <BasicHtmlSlideEditor
                    item={boardSelectedEntry.entry.item}
                    settings={settings}
                    isLocked={isLocked}
                    onUpdate={(patch) => onUpdate(boardSelectedEntry.entry.item.id, patch)}
                    onOpenImageModal={() => onOpenImageModal(boardSelectedEntry.entry.item.id)}
                    onExportPpt={() => onExportItemPpt?.(boardSelectedEntry.entry.item)}
                    onExportPdf={() => onExportItemPdf?.(boardSelectedEntry.entry.item)}
                    requireUnlock={requireUnlock}
                  />
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    <div className={boardSelectedEntry.entry.item.imageUrl ? 'lg:col-span-8' : 'lg:col-span-12'}>
                      {isLocked ? (
                        <div className="p-3 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap text-slate-800 dark:text-slate-100 bg-slate-50/60 dark:bg-slate-950/60 rounded-lg border border-slate-100 dark:border-slate-800">
                          {boardSelectedEntry.entry.item.content?.trim() || '작성된 내용이 없습니다.'}
                        </div>
                      ) : (
                        <textarea
                          rows={8}
                          value={boardSelectedEntry.entry.item.content}
                          onChange={(e) => {
                            const val = e.target.value;
                            requireUnlock(
                              () => onUpdate(boardSelectedEntry.entry.item.id, { content: val }),
                              '내용을 입력하려면 비밀번호를 입력하세요.'
                            );
                          }}
                          placeholder="기술 내용을 입력하세요..."
                          className="w-full p-3 text-xs sm:text-sm leading-relaxed bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-400 resize-y"
                        />
                      )}
                    </div>
                    {boardSelectedEntry.entry.item.imageUrl && (
                      <div className="lg:col-span-4">
                        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2 flex items-center justify-center">
                          <img
                            src={boardSelectedEntry.entry.item.imageUrl}
                            alt={boardSelectedEntry.entry.item.title}
                            referrerPolicy="no-referrer"
                            className="max-h-72 max-w-full object-contain rounded"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Prev / Next Article Navigation Footer */}
              <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950/60 flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  disabled={!boardSelectedEntry.prevEntry}
                  onClick={() =>
                    boardSelectedEntry.prevEntry &&
                    setBoardSelectedId(boardSelectedEntry.prevEntry.item.id)
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 disabled:opacity-40 max-w-[42%] cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {boardSelectedEntry.prevEntry
                      ? boardSelectedEntry.prevEntry.item.title
                      : '이전 항목 없음'}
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
                  disabled={!boardSelectedEntry.nextEntry}
                  onClick={() =>
                    boardSelectedEntry.nextEntry &&
                    setBoardSelectedId(boardSelectedEntry.nextEntry.item.id)
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 disabled:opacity-40 max-w-[42%] cursor-pointer"
                >
                  <span className="truncate">
                    {boardSelectedEntry.nextEntry
                      ? boardSelectedEntry.nextEntry.item.title
                      : '다음 항목 없음'}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>
            </div>
          ) : (
            /* Compact Bulletin Board List */
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
              {/* Compact Count & Search Toolbar */}
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {boardGroupFilter === 'all' ? '전체 목록' : boardGroupFilter}
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="font-mono-num">
                    총 <strong className="text-slate-800 dark:text-slate-200">{boardFilteredEntries.length}</strong>건
                  </span>
                </div>

                <div className="relative w-full sm:w-64 shrink-0">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={boardSearch}
                    onChange={(e) => setBoardSearch(e.target.value)}
                    placeholder="제목, 분류, 내용 검색..."
                    className="w-full h-8 pl-8 pr-7 text-xs bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-950 focus:border-slate-400"
                  />
                  {boardSearch && (
                    <button
                      type="button"
                      onClick={() => setBoardSearch('')}
                      aria-label="검색어 지우기"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {boardFilteredEntries.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-2">
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                    검색 조건에 맞는 문서가 없습니다.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setBoardGroupFilter('all');
                      setBoardSearch('');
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
                    <table className="w-full min-w-[740px] text-left border-collapse">
                      <thead>
                        <tr className="agear-sheet-thead text-[11px] font-semibold">
                          <th className="py-2.5 pl-4 pr-2 w-14 text-center whitespace-nowrap">No.</th>
                          <th className="py-2.5 px-3 w-[180px] whitespace-nowrap">분류</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">제목</th>
                          {enableHtmlSlides && (
                            <th className="py-2.5 px-3 w-28 text-center whitespace-nowrap">슬라이드</th>
                          )}
                          <th className="py-2.5 px-3 w-28 text-right whitespace-nowrap">수정일</th>
                          <th className="py-2.5 pl-2 pr-4 w-36 text-right whitespace-nowrap">바로가기</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                        {boardPageRows.map(({ item, index, groupName }) => {
                          const pageCount = enableHtmlSlides ? getNoteSlidePages(item).length : 0;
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
                                {index + 1}
                              </td>
                              <td className="py-2.5 px-3 max-w-[180px]">
                                <span
                                  className="block truncate text-[11.5px] font-medium text-slate-600 dark:text-slate-300"
                                  title={groupName}
                                >
                                  {groupName}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 min-w-[220px]">
                                <div className="flex items-center gap-2 min-w-0">
                                  {item.imageUrl && (
                                    <img
                                      src={item.imageUrl}
                                      alt={item.title}
                                      referrerPolicy="no-referrer"
                                      className="w-7 h-6 rounded border border-slate-200 dark:border-slate-700 object-cover shrink-0"
                                    />
                                  )}
                                  <span className="font-semibold text-[13px] text-slate-900 dark:text-slate-100 truncate hover:underline">
                                    {item.title || '제목 없음'}
                                  </span>
                                </div>
                              </td>
                              {enableHtmlSlides && (
                                <td className="py-2.5 px-3 text-center font-mono-num text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                  {pageCount}p · {item.slideSize === '4:3' ? '4:3' : '16:9'}
                                </td>
                              )}
                              <td className="py-2.5 px-3 text-right font-mono-num text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                {item.updatedAt || '-'}
                              </td>
                              <td
                                className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setBoardSelectedId(item.id)}
                                    style={{ backgroundColor: 'var(--agear-accent)' }}
                                    className="px-2 py-1 text-[11px] font-semibold text-white rounded hover:opacity-90 whitespace-nowrap cursor-pointer"
                                  >
                                    열기
                                  </button>
                                  {enableHtmlSlides && onExportItemPpt && (
                                    <button
                                      type="button"
                                      onClick={() => onExportItemPpt(item)}
                                      title="PPT(.pptx) 출력"
                                      className="px-1.5 py-1 text-[10.5px] font-semibold text-orange-700 dark:text-orange-300 bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800 rounded hover:bg-orange-100 whitespace-nowrap cursor-pointer"
                                    >
                                      PPT
                                    </button>
                                  )}
                                  {enableHtmlSlides && onExportItemPdf && (
                                    <button
                                      type="button"
                                      onClick={() => onExportItemPdf(item)}
                                      title="PDF 출력"
                                      className="px-1.5 py-1 text-[10.5px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded hover:bg-rose-100 whitespace-nowrap cursor-pointer"
                                    >
                                      PDF
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Compact List */}
                  <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
                    {boardPageRows.map(({ item, index, groupName }) => {
                      const pageCount = enableHtmlSlides ? getNoteSlidePages(item).length : 0;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setBoardSelectedId(item.id)}
                          className="w-full text-left px-3.5 py-3 flex items-center justify-between gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="font-mono-num font-bold text-slate-400">#{index + 1}</span>
                              <span className="truncate">{groupName}</span>
                              {enableHtmlSlides && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono-num shrink-0">{pageCount}p</span>
                                </>
                              )}
                            </div>
                            <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {item.title || '제목 없음'}
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>
                      );
                    })}
                  </div>

                  {/* Board Footer: Count + Page Size + Pagination */}
                  <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2.5 text-slate-500 dark:text-slate-400 font-mono-num">
                      <span>
                        {boardStartIdx + 1}–{Math.min(boardStartIdx + effectiveBoardPageSize, boardFilteredEntries.length)} / 총{' '}
                        <strong className="text-slate-800 dark:text-slate-200">{boardFilteredEntries.length}</strong>건
                      </span>
                      <select
                        aria-label="페이지당 표시 개수"
                        value={boardPageSize}
                        onChange={(e) => setBoardPageSize(Number(e.target.value))}
                        className="h-7 px-2 text-[11px] font-sans font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <option value={10}>10개씩 보기</option>
                        <option value={15}>15개씩 보기</option>
                        <option value={30}>30개씩 보기</option>
                        <option value={0}>전체 보기</option>
                      </select>
                    </div>

                    {boardTotalPages > 1 && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={safeBoardPage <= 1}
                          onClick={() => setBoardPage((p) => Math.max(1, p - 1))}
                          aria-label="이전 페이지"
                          className="inline-flex items-center justify-center w-7 h-7 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        {Array.from({ length: boardTotalPages }, (_, i) => i + 1).map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setBoardPage(p)}
                            style={p === safeBoardPage ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                            className={`min-w-[28px] h-7 px-2 rounded text-[11px] font-mono-num font-semibold border transition-colors cursor-pointer ${
                              p === safeBoardPage
                                ? 'text-white border-transparent'
                                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            {p}
                          </button>
                        ))}
                        <button
                          type="button"
                          disabled={safeBoardPage >= boardTotalPages}
                          onClick={() => setBoardPage((p) => Math.min(boardTotalPages, p + 1))}
                          aria-label="다음 페이지"
                          className="inline-flex items-center justify-center w-7 h-7 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {visibleGroupedSections.map((group) => {
            const isGroupCollapsed = !!collapsedGroups[group.name];

            return (
              <div
                key={group.name}
                className="bg-slate-100/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
              >
                {/* Group Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-3.5 py-2.5 bg-slate-100/90 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => toggleGroupCollapse(group.name)}
                      aria-expanded={!isGroupCollapsed}
                      className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded cursor-pointer shrink-0"
                    >
                      {isGroupCollapsed ? (
                        <ChevronRight className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                    <Folder className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    {isLocked ? (
                      <button
                        type="button"
                        onClick={() => toggleGroupCollapse(group.name)}
                        className="text-left text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 truncate cursor-pointer"
                      >
                        {group.name}
                      </button>
                    ) : (
                      <GroupTitleInput
                        value={group.name}
                        onCommit={(nextName) =>
                          requireUnlock(
                            () => {
                              onRenameGroup(group.name, nextName);
                              setCollapsedGroups((prev) => {
                                const copy = { ...prev };
                                copy[nextName] = !!copy[group.name];
                                delete copy[group.name];
                                return copy;
                              });
                            },
                            '그룹명을 수정하려면 비밀번호를 입력하세요.'
                          )
                        }
                      />
                    )}
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                      ({group.entries.length}개)
                    </span>
                  </div>

                  {!isLocked && (
                    <button
                      type="button"
                      onClick={() =>
                        requireUnlock(() => {
                          setCollapsedGroups((prev) => ({ ...prev, [group.name]: false }));
                          onAdd(group.name);
                        }, '이 그룹에 새 항목을 추가하려면 비밀번호를 입력하세요.')
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300 bg-white dark:bg-slate-950 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-50 dark:hover:bg-blue-950/50 cursor-pointer shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                      <span>항목 추가</span>
                    </button>
                  )}
                </div>

                {/* Group Items */}
                {!isGroupCollapsed && (
                  <div className="p-2 sm:p-2.5 space-y-2.5">
                    {group.entries.map(({ item, flatIndex }, idxInGroup) => {
                      const isExpanded = !!expandedIds[item.id];
                      const isHighlighted = highlightedId === item.id;
                      const isDragTarget = dragOverIndex === flatIndex && dragIndex !== flatIndex;

                      return (
                        <div
                          key={item.id}
                          draggable={!isLocked && dragArmedId === item.id}
                          onDragStart={(e) => {
                            if (dragArmedId !== item.id) {
                              e.preventDefault();
                              return;
                            }
                            setDragIndex(flatIndex);
                          }}
                          onDragOver={(e) => {
                            if (dragIndex === null) return;
                            e.preventDefault();
                            setDragOverIndex(flatIndex);
                          }}
                          onDragLeave={() => setDragOverIndex(null)}
                          onDrop={(e) => {
                            if (dragIndex === null) return;
                            e.preventDefault();
                            if (dragIndex !== flatIndex) {
                              const draggedItem = items[dragIndex];
                              const targetGroup = (item.groupName || '').trim() || DEFAULT_GROUP_NAME;
                              const draggedGroup =
                                (draggedItem?.groupName || '').trim() || DEFAULT_GROUP_NAME;
                              requireUnlock(() => {
                                if (draggedItem && draggedGroup !== targetGroup) {
                                  onUpdate(draggedItem.id, { groupName: targetGroup });
                                }
                                onReorder(dragIndex, flatIndex);
                              }, '항목 순서를 변경하려면 비밀번호를 입력하세요.');
                            }
                            setDragIndex(null);
                            setDragOverIndex(null);
                            setDragArmedId(null);
                          }}
                          onDragEnd={() => {
                            setDragIndex(null);
                            setDragOverIndex(null);
                            setDragArmedId(null);
                          }}
                          className={`bg-white dark:bg-slate-900 border rounded-xl transition-colors ${
                            isDragTarget
                              ? 'border-blue-500 ring-2 ring-blue-500/20'
                              : isHighlighted
                              ? 'border-blue-500 ring-2 ring-blue-500/25'
                              : 'border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          {/* Accordion Header */}
                          <div className="flex items-center gap-2 sm:gap-3 px-2.5 sm:px-4 py-2.5 sm:py-3">
                            {/* Drag Handle (Edit Mode Only) */}
                            {!isLocked && (
                              <div
                                onMouseDown={() => setDragArmedId(item.id)}
                                onMouseUp={() => setDragArmedId(null)}
                                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-grab active:cursor-grabbing shrink-0"
                                title="드래그하여 상하 순서 및 그룹 이동"
                              >
                                <GripVertical className="w-4 h-4" />
                              </div>
                            )}

                            {/* Expand Toggle */}
                            <button
                              type="button"
                              onClick={() => toggleExpand(item.id)}
                              aria-expanded={isExpanded}
                              className="p-1.5 sm:p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded cursor-pointer shrink-0"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                            </button>

                            {/* Thumbnail Image Slot */}
                            {isLocked ? (
                              item.imageUrl ? (
                                <button
                                  type="button"
                                  onClick={() => toggleExpand(item.id)}
                                  className="w-11 h-9 sm:w-12 sm:h-10 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 flex items-center justify-center overflow-hidden shrink-0 cursor-pointer"
                                >
                                  <img
                                    src={item.imageUrl}
                                    alt={item.title}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                </button>
                              ) : null
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  requireUnlock(
                                    () => onOpenImageModal(item.id),
                                    '이미지를 입력/변경하려면 비밀번호를 입력하세요.'
                                  )
                                }
                                className="w-11 h-9 sm:w-12 sm:h-10 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 flex items-center justify-center overflow-hidden shrink-0 hover:border-blue-500 transition-colors cursor-pointer"
                                title="클릭하여 이미지 붙여넣기 / 업로드 / 형상 불러오기"
                              >
                                {item.imageUrl ? (
                                  <img
                                    src={item.imageUrl}
                                    alt={item.title}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <ImagePlus className="w-4 h-4 text-slate-400" />
                                )}
                              </button>
                            )}

                            {/* Title (Clean Clickable Heading in Viewer Mode, Editable Input in Edit Mode) */}
                            <div className="flex-1 min-w-0">
                              {isLocked ? (
                                <button
                                  type="button"
                                  onClick={() => toggleExpand(item.id)}
                                  className="w-full text-left text-sm font-semibold text-slate-900 dark:text-slate-100 py-1 truncate cursor-pointer"
                                >
                                  {item.title || '제목 없음'}
                                </button>
                              ) : (
                                <input
                                  type="text"
                                  value={item.title}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    requireUnlock(
                                      () => onUpdate(item.id, { title: val }),
                                      '제목을 수정하려면 비밀번호를 입력하세요.'
                                    );
                                  }}
                                  placeholder="항목 제목을 입력하세요"
                                  className="w-full text-sm font-semibold text-slate-900 dark:text-slate-100 bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-blue-500 focus:bg-slate-50 dark:focus:bg-slate-950 rounded px-2 py-1 focus:outline-none truncate"
                                />
                              )}
                            </div>

                            {/* Metadata, Per-Item Export & Delete */}
                            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                              {enableHtmlSlides && (
                                <>
                                  <span
                                    className="hidden sm:inline text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap"
                                    title="슬라이드 페이지 수 및 PPT 비율"
                                  >
                                    {getNoteSlidePages(item).length}p · {item.slideSize === '4:3' ? '4:3' : '16:9'}
                                  </span>
                                  {onExportItemPpt && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onExportItemPpt(item);
                                      }}
                                      title="이 항목만 PPT(.pptx)로 출력"
                                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-orange-700 dark:text-orange-300 bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800 rounded-md hover:bg-orange-100 dark:hover:bg-orange-950/70 transition-colors cursor-pointer"
                                    >
                                      <Presentation className="w-3 h-3" />
                                      <span className="hidden sm:inline">PPT</span>
                                    </button>
                                  )}
                                  {onExportItemPdf && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onExportItemPdf(item);
                                      }}
                                      title="이 항목만 PDF로 출력"
                                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-md hover:bg-rose-100 dark:hover:bg-rose-950/70 transition-colors cursor-pointer"
                                    >
                                      <FileText className="w-3 h-3" />
                                      <span className="hidden sm:inline">PDF</span>
                                    </button>
                                  )}
                                </>
                              )}
                              <span className="hidden md:inline text-[11px] font-mono text-slate-400">
                                #{String(idxInGroup + 1).padStart(2, '0')} · {item.updatedAt}
                              </span>
                              {!isLocked && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    requireUnlock(
                                      () => onDelete(item.id),
                                      '항목을 삭제하려면 비밀번호를 입력하세요.'
                                    )
                                  }
                                  aria-label="항목 삭제"
                                  className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Collapsible Body */}
                          {isExpanded && (
                            <div className="px-2.5 sm:px-4 pb-3 sm:pb-4 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
                              {!isLocked && groupNames.length > 1 && (
                                <div className="flex items-center justify-end gap-2">
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                    소속 그룹:
                                  </span>
                                  <select
                                    value={(item.groupName || '').trim() || DEFAULT_GROUP_NAME}
                                    onChange={(e) => {
                                      const nextGroup = e.target.value;
                                      requireUnlock(
                                        () => onUpdate(item.id, { groupName: nextGroup }),
                                        '항목의 그룹을 이동하려면 비밀번호를 입력하세요.'
                                      );
                                    }}
                                    className="px-2 py-1 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100"
                                  >
                                    {groupNames.map((gn) => (
                                      <option key={gn} value={gn}>
                                        {gn}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}

                              {enableHtmlSlides ? (
                                <BasicHtmlSlideEditor
                                  item={item}
                                  settings={settings}
                                  isLocked={isLocked}
                                  onUpdate={(patch) => onUpdate(item.id, patch)}
                                  onOpenImageModal={() => onOpenImageModal(item.id)}
                                  onExportPpt={() => onExportItemPpt?.(item)}
                                  onExportPdf={() => onExportItemPdf?.(item)}
                                  requireUnlock={requireUnlock}
                                />
                              ) : (
                                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                                  {/* Text Area / Read-Only Prose */}
                                  <div className={item.imageUrl ? 'lg:col-span-8' : 'lg:col-span-12'}>
                                    {isLocked ? (
                                      <div className="p-3 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap text-slate-800 dark:text-slate-100 bg-slate-50/60 dark:bg-slate-950/60 rounded-lg border border-slate-100 dark:border-slate-800">
                                        {item.content?.trim() || '작성된 내용이 없습니다.'}
                                      </div>
                                    ) : (
                                      <>
                                        <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                                          기술 내용 메모
                                        </label>
                                        <textarea
                                          rows={7}
                                          value={item.content}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            requireUnlock(
                                              () => onUpdate(item.id, { content: val }),
                                              '내용을 입력하려면 비밀번호를 입력하세요.'
                                            );
                                          }}
                                          placeholder="기어 설계 및 제조 검토 내용을 입력하세요..."
                                          className="w-full p-3 text-xs sm:text-sm leading-relaxed bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 resize-y"
                                        />
                                      </>
                                    )}
                                  </div>

                                  {/* Expanded Image Panel */}
                                  {item.imageUrl ? (
                                    <div className="lg:col-span-4 flex flex-col gap-2">
                                      <div className="flex items-center justify-between">
                                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                          첨부 형상 이미지
                                        </span>
                                        {!isLocked && (
                                          <div className="flex items-center gap-2">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                requireUnlock(
                                                  () => onOpenImageModal(item.id),
                                                  '이미지를 변경하려면 비밀번호를 입력하세요.'
                                                )
                                              }
                                              className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                                            >
                                              변경
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                requireUnlock(
                                                  () =>
                                                    onUpdate(item.id, {
                                                      imageUrl: undefined,
                                                      imageId: undefined,
                                                    }),
                                                  '이미지를 제거하려면 비밀번호를 입력하세요.'
                                                )
                                              }
                                              className="text-[11px] font-medium text-slate-400 hover:text-rose-600 cursor-pointer"
                                            >
                                              제거
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                      <div
                                        onClick={
                                          isLocked
                                            ? undefined
                                            : () =>
                                                requireUnlock(
                                                  () => onOpenImageModal(item.id),
                                                  '이미지를 변경하려면 비밀번호를 입력하세요.'
                                                )
                                        }
                                        className={`flex-1 min-h-[160px] max-h-64 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2 flex items-center justify-center overflow-hidden ${
                                          isLocked ? '' : 'cursor-pointer hover:border-blue-500 transition-colors'
                                        }`}
                                      >
                                        <img
                                          src={item.imageUrl}
                                          alt={item.title}
                                          referrerPolicy="no-referrer"
                                          className="max-h-full max-w-full object-contain rounded"
                                        />
                                      </div>
                                    </div>
                                  ) : null}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
