import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ExternalLink,
  Layers,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { GearPart, GearType } from '../types/gear';
import { calculateGearMetrics } from '../utils/gearMath';
import { getPartGearElements } from '../utils/gearPartHelpers';
import { SAMPLE_PARTS_COUNT } from '../utils/samplePartsGenerator';

interface PartsSettingsPanelProps {
  gears: GearPart[];
  onGenerateSamples: () => number;
  onDeleteAllSamples: () => number;
  onDeleteGear: (id: string) => void;
  onOpenGearInModeling?: (gearId: string, tab?: 'design' | 'tool' | 'heat' | 'comp') => void;
  requireUnlock: (action: () => void, desc?: string) => void;
}

type OriginFilter = 'all' | 'sample' | 'regular';
type GearTypeFilter = 'all' | GearType;

const GEAR_TYPE_COLORS: Record<GearType, string> = {
  인볼루트:
    'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800',
  '스플라인(EX)':
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
  '스플라인(IN)':
    'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800',
  베벨기어:
    'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
};

function countHeatOrders(gear: GearPart): number {
  const entries = gear.heatEntries || [];
  if (entries.length === 0) return 0;
  const set = new Set<string>();
  entries.forEach((e) => set.add((e.batchNo || '').trim() || '__default__'));
  return set.size;
}

export const PartsSettingsPanel: React.FC<PartsSettingsPanelProps> = ({
  gears,
  onGenerateSamples,
  onDeleteAllSamples,
  onDeleteGear,
  onOpenGearInModeling,
  requireUnlock,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [originFilter, setOriginFilter] = useState<OriginFilter>('all');
  const [typeFilter, setTypeFilter] = useState<GearTypeFilter>('all');
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'info'; text: string } | null>(null);

  const stats = useMemo(() => {
    const sampleCount = gears.filter((g) => g.isSample === true).length;
    const regularCount = gears.length - sampleCount;
    return {
      total: gears.length,
      sampleCount,
      regularCount,
    };
  }, [gears]);

  const filteredGears = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return gears.filter((g) => {
      if (originFilter === 'sample' && g.isSample !== true) return false;
      if (originFilter === 'regular' && g.isSample === true) return false;
      if (typeFilter !== 'all' && g.gearType !== typeFilter) return false;
      if (!q) return true;
      return (
        (g.gearName || '').toLowerCase().includes(q) ||
        (g.partNumber || '').toLowerCase().includes(q) ||
        (g.project || '').toLowerCase().includes(q) ||
        (g.moduleName || '').toLowerCase().includes(q) ||
        (g.gearType || '').toLowerCase().includes(q)
      );
    });
  }, [gears, originFilter, searchQuery, typeFilter]);

  const showNotice = (type: 'ok' | 'info', text: string) => {
    setNotice({ type, text });
  };

  const handleGenerateClick = () => {
    setConfirmBulkDelete(false);
    setPendingDeleteId(null);
    requireUnlock(() => {
      const added = onGenerateSamples();
      showNotice(
        'ok',
        `임의 샘플 부품 ${added}건(기어 제원 · 공구 · 열처리 검사/핀 · 가공 보정 포함)이 생성되었습니다. 기존 등록 부품 ${stats.regularCount}건은 그대로 유지됩니다.`
      );
    }, '임의 샘플 부품을 생성하려면 비밀번호를 입력하세요.');
  };

  const handleConfirmBulkDelete = () => {
    requireUnlock(() => {
      const removed = onDeleteAllSamples();
      setConfirmBulkDelete(false);
      setPendingDeleteId(null);
      showNotice(
        'info',
        `임의 입력 샘플 부품 ${removed}건을 일괄 삭제했습니다. 기존 등록 부품은 유지되었습니다.`
      );
    }, '임의 입력 샘플 부품을 일괄 삭제하려면 비밀번호를 입력하세요.');
  };

  const handleConfirmRowDelete = (gear: GearPart) => {
    requireUnlock(() => {
      onDeleteGear(gear.id);
      setPendingDeleteId(null);
      showNotice(
        'info',
        `[${gear.partNumber || gear.gearName}] 부품이 삭제되었습니다.`
      );
    }, '부품을 삭제하려면 비밀번호를 입력하세요.');
  };

  return (
    <div className="space-y-4">
      {/* 1. Top KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            전체 부품
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
              {stats.total}
            </span>
            <span className="text-xs text-slate-400">건</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            사용자 등록 부품 (보존 대상)
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
              {stats.regularCount}
            </span>
            <span className="text-xs text-slate-400">건</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3.5">
          <div className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
            임의 입력 샘플 부품
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold font-mono tabular-nums text-indigo-700 dark:text-indigo-300">
              {stats.sampleCount}
            </span>
            <span className="text-xs text-slate-400">건</span>
          </div>
        </div>
      </div>

      {/* 2. Sample Parts Generator & Bulk Delete Control Panel */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                임의 샘플 부품 일괄 입력 및 삭제
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              실무 규격 기반의 샘플 부품 <span className="font-semibold text-slate-700 dark:text-slate-200">{SAMPLE_PARTS_COUNT}개</span>(인볼루트 8 · 스플라인 EX 5 · 스플라인 IN 4 · 베벨기어 3)를 기어 제원, 공구 설계, 열처리 검사(도면·핀·지시선), 가공 보정 데이터까지 일괄 생성합니다. 생성된 부품에는 <span className="font-semibold text-indigo-600 dark:text-indigo-400">샘플</span> 태그가 부여되어 기존 등록 부품에 영향 없이 샘플만 일괄 삭제할 수 있습니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleGenerateClick}
              style={{ backgroundColor: 'var(--agear-accent)' }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg shadow-xs hover:opacity-95 transition-opacity cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>임의 부품 {SAMPLE_PARTS_COUNT}개 샘플 생성</span>
            </button>

            <button
              type="button"
              disabled={stats.sampleCount === 0}
              onClick={() => {
                setPendingDeleteId(null);
                setConfirmBulkDelete((prev) => !prev);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                stats.sampleCount === 0
                  ? 'border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-600 bg-slate-50 dark:bg-slate-950 cursor-not-allowed'
                  : 'border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/60 cursor-pointer'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>임의 입력 부품 삭제 ({stats.sampleCount})</span>
            </button>
          </div>
        </div>

        {/* Inline Bulk Delete Confirmation Bar */}
        {confirmBulkDelete && stats.sampleCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/80 dark:bg-rose-950/40">
            <div className="flex items-center gap-2 text-xs text-rose-800 dark:text-rose-200">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>
                임의 입력된 <strong>샘플 부품 {stats.sampleCount}건</strong>을 모두 삭제합니다. 기존 사용자 등록 부품 {stats.regularCount}건은 유지됩니다.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmBulkDelete(false)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                onClick={handleConfirmBulkDelete}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md cursor-pointer"
              >
                샘플 {stats.sampleCount}건 일괄 삭제
              </button>
            </div>
          </div>
        )}

        {/* Inline Operation Notice */}
        {notice && (
          <div
            className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border text-xs ${
              notice.type === 'ok'
                ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            <div className="flex items-center gap-2">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              aria-label="알림 닫기"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* 3. Full Parts Search & Individual Delete Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              전체 부품 목록 관리
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              검색 결과 <span className="font-mono font-semibold tabular-nums">{filteredGears.length}</span> / 전체{' '}
              <span className="font-mono font-semibold tabular-nums">{gears.length}</span>건
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search Input */}
            <div className="relative flex-1 min-w-[200px] sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="품번 · 부품명 · 사업 · 모듈 검색"
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="검색어 지우기"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Origin Segmented Filter */}
            <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              {(
                [
                  { key: 'all', label: `전체 ${stats.total}` },
                  { key: 'sample', label: `샘플 ${stats.sampleCount}` },
                  { key: 'regular', label: `등록 ${stats.regularCount}` },
                ] as Array<{ key: OriginFilter; label: string }>
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setOriginFilter(opt.key)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    originFilter === opt.key
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Gear Type Filter */}
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as GearTypeFilter)}
              className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <option value="all">전체 기어종류</option>
              <option value="인볼루트">인볼루트</option>
              <option value="스플라인(EX)">스플라인(EX)</option>
              <option value="스플라인(IN)">스플라인(IN)</option>
              <option value="베벨기어">베벨기어</option>
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          {filteredGears.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {gears.length === 0
                  ? '등록된 부품이 없습니다.'
                  : '검색 조건에 일치하는 부품이 없습니다.'}
              </p>
              {gears.length === 0 && (
                <button
                  type="button"
                  onClick={handleGenerateClick}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>임의 샘플 부품 {SAMPLE_PARTS_COUNT}개 바로 생성하기</span>
                </button>
              )}
            </div>
          ) : (
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="px-3 py-2.5 text-center w-10">#</th>
                  <th className="px-3 py-2.5 text-left w-20">구분</th>
                  <th className="px-3 py-2.5 text-left">사업명 / 모듈명</th>
                  <th className="px-3 py-2.5 text-left">품번 / 부품명</th>
                  <th className="px-3 py-2.5 text-left">기어 제원</th>
                  <th className="px-3 py-2.5 text-left">연동 데이터 (공구·열처리·보정)</th>
                  <th className="px-3 py-2.5 text-right w-36">관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredGears.map((gear, idx) => {
                  const elements = getPartGearElements(gear);
                  const primary = elements[0];
                  const metrics = primary
                    ? calculateGearMetrics(primary.gearType, primary.specs)
                    : null;
                  const toolCount = gear.toolDesigns?.length || 0;
                  const heatOrders = countHeatOrders(gear);
                  const heatRows = gear.heatEntries?.length || 0;
                  const compCount = gear.compEntries?.length || 0;
                  const isConfirming = pendingDeleteId === gear.id;

                  return (
                    <tr
                      key={gear.id}
                      className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors ${
                        gear.excludedFromReview ? 'opacity-65' : ''
                      }`}
                    >
                      <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-col items-start gap-1">
                          {gear.isSample ? (
                            <span className="inline-block px-1.5 py-0.5 text-[10px] font-bold rounded border bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800">
                              샘플
                            </span>
                          ) : (
                            <span className="inline-block px-1.5 py-0.5 text-[10px] font-semibold rounded border bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
                              등록
                            </span>
                          )}
                          {gear.excludedFromReview && (
                            <span className="text-[10px] font-medium text-slate-400">
                              검토제외
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 min-w-[140px]">
                        <div className="font-semibold text-slate-800 dark:text-slate-100 truncate max-w-[180px]">
                          {gear.project || '-'}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                          {gear.moduleName || '-'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 min-w-[170px]">
                        <div className="flex items-center gap-1.5">
                          {gear.partNumber && (
                            <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              {gear.partNumber}
                            </span>
                          )}
                          {elements.length > 1 && (
                            <span className="px-1.5 py-0.2 text-[10px] font-semibold rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              기어 {elements.length}
                            </span>
                          )}
                        </div>
                        <div className="font-bold text-slate-900 dark:text-slate-100 truncate max-w-[220px]">
                          {gear.gearName}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${
                              GEAR_TYPE_COLORS[gear.gearType]
                            }`}
                          >
                            {gear.gearType}
                          </span>
                          {primary && metrics && (
                            <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                              m={primary.specs.module} · z={primary.specs.teeth} · d=
                              {metrics.pitchDiameter.toFixed(2)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                        <div className="flex items-center gap-2">
                          <span>공구 {toolCount}</span>
                          <span className="text-slate-300 dark:text-slate-700">|</span>
                          <span>
                            열처리 {heatOrders}오더({heatRows})
                          </span>
                          <span className="text-slate-300 dark:text-slate-700">|</span>
                          <span>보정 {compCount}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        {isConfirming ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleConfirmRowDelete(gear)}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded cursor-pointer"
                            >
                              삭제
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteId(null)}
                              className="px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded cursor-pointer"
                            >
                              취소
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            {onOpenGearInModeling && (
                              <button
                                type="button"
                                onClick={() => onOpenGearInModeling(gear.id, 'design')}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded cursor-pointer"
                                title="모델링 화면에서 열기"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>열기</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmBulkDelete(false);
                                setPendingDeleteId(gear.id);
                              }}
                              className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              title="부품 개별 삭제"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
