import React from 'react';
import { AppData, GearPart, MainMenuKey, NoteItem, SetSubTab, SimSubTab } from '../types/gear';
import { calculateGearMetrics, mmToIn } from '../utils/gearMath';
import { getViewTitle } from '../utils/exportUtils';
import { formatIORoleLabel, getPartGearElements, hasIOInfo } from '../utils/gearPartHelpers';
import { getNoteSlidePages, getSlideDimensions, sanitizeSlideHtml } from '../utils/htmlSlideUtils';
import { getSlideSurfaceStyle, resolveSlideTheme } from '../utils/slideTheme';
import { hasPinLeaderCoords, resolvePinStyleSettings } from '../utils/pinStyle';
import { PinBadgeVisual, PinLeaderSvgLine } from './PinBadge';

interface PrintReportViewProps {
  data: AppData;
  activeMenu: MainMenuKey;
  simTab: SimSubTab;
  setTab: SetSubTab;
  selectedGear?: GearPart;
  singleNoteTarget?: NoteItem | null;
}

export const PrintReportView: React.FC<PrintReportViewProps> = ({
  data,
  activeMenu,
  simTab,
  setTab,
  selectedGear,
  singleNoteTarget,
}) => {
  const title = getViewTitle({ data, activeMenu, simTab, setTab, selectedGear });
  const today = new Date().toISOString().slice(0, 10);

  // Dedicated per-item PPT-sized PDF slide print mode
  if (singleNoteTarget) {
    const dim = getSlideDimensions(singleNoteTarget.slideSize);
    const pages = getNoteSlidePages(singleNoteTarget);
    const accentColor = data.settings.accentColor || '#2563eb';
    const showCi = !!(data.settings.showCiInHeader && data.settings.ciLogoDataUrl);
    const slideTheme = resolveSlideTheme(data.settings);
    const surfaceStyle = getSlideSurfaceStyle(slideTheme);

    return (
      <div id="print-report-root" className="hidden print-only bg-white text-slate-900">
        <style>{`@media print { @page { size: ${dim.cssPageSize}; margin: 0; } .print-slide-page { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
        {pages.map((page, idx) => {
          const safeHtml = sanitizeSlideHtml(page.html);
          const hasInlineImg = /<img\b/i.test(safeHtml);
          const showFallbackImg = idx === 0 && !!singleNoteTarget.imageUrl && !hasInlineImg;

          return (
            <div
              key={page.id}
              className="print-slide-page relative flex flex-col overflow-hidden"
              style={{
                width: `${dim.inW}in`,
                height: `${dim.inH}in`,
                ...surfaceStyle,
              }}
            >
              {slideTheme.backgroundImageDataUrl && (
                <img
                  src={slideTheme.backgroundImageDataUrl}
                  alt=""
                  className="absolute inset-0 w-full h-full object-cover"
                  style={{ opacity: slideTheme.backgroundImageOpacity }}
                />
              )}

              {/* PPT Slide Header */}
              {slideTheme.showHeaderBar && (
                <div
                  className="relative z-10 shrink-0 px-8 flex items-center justify-between"
                  style={{
                    height: '0.68in',
                    backgroundColor: slideTheme.headerBgColor,
                    color: slideTheme.headerTextColor,
                    borderBottom: slideTheme.showAccentBar ? `4px solid ${accentColor}` : 'none',
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-base font-extrabold tracking-tight">A.GEAR</span>
                    <span className="w-px h-4 opacity-35 bg-current" />
                    <span className="text-sm font-semibold truncate opacity-95">
                      {singleNoteTarget.title || '제목 없음'}
                    </span>
                    {singleNoteTarget.groupName?.trim() && (
                      <span className="text-xs font-medium opacity-80 px-2 py-0.5 rounded bg-black/15">
                        {singleNoteTarget.groupName.trim()}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {showCi && data.settings.ciLogoDataUrl && (
                      <img
                        src={data.settings.ciLogoDataUrl}
                        alt="CI"
                        className="h-7 w-auto max-w-[100px] object-contain"
                      />
                    )}
                    <span className="text-xs font-mono opacity-80">
                      {idx + 1} / {pages.length}
                    </span>
                  </div>
                </div>
              )}

              {/* Optional Slide Subtitle */}
              {page.title?.trim() && (
                <div className="relative z-10 shrink-0 px-8 pt-5 pb-1">
                  <div
                    className="text-xl font-extrabold border-b pb-1.5"
                    style={{
                      color: slideTheme.isDarkBackground ? '#f8fafc' : '#0f172a',
                      borderColor: slideTheme.isDarkBackground ? 'rgba(148,163,184,0.28)' : '#e2e8f0',
                    }}
                  >
                    {page.title.trim()}
                  </div>
                </div>
              )}

              {/* Slide Body */}
              <div className="relative z-10 flex-1 min-h-0 px-8 py-5 flex gap-6 overflow-hidden">
                <div className={showFallbackImg ? 'flex-1 min-w-0' : 'w-full'}>
                  {safeHtml.trim() ? (
                    <div
                      className="agear-slide-html"
                      style={{ color: slideTheme.isDarkBackground ? '#f1f5f9' : '#0f172a' }}
                      dangerouslySetInnerHTML={{ __html: safeHtml }}
                    />
                  ) : (
                    <p className="text-sm opacity-45">(내용 없음)</p>
                  )}
                </div>
                {showFallbackImg && singleNoteTarget.imageUrl && (
                  <div className="w-[34%] shrink-0 flex items-center justify-center bg-slate-50/90 border border-slate-200 rounded-lg p-3">
                    <img
                      src={singleNoteTarget.imageUrl}
                      alt={singleNoteTarget.title}
                      className="max-w-full max-h-full object-contain rounded"
                    />
                  </div>
                )}
              </div>

              {/* Slide Footer */}
              {slideTheme.showFooter && (
                <div
                  className="relative z-10 shrink-0 px-8 border-t flex items-center justify-between text-[11px]"
                  style={{
                    height: '0.4in',
                    borderColor: slideTheme.isDarkBackground ? 'rgba(148,163,184,0.22)' : '#e2e8f0',
                    color: '#94a3b8',
                  }}
                >
                  <span>{slideTheme.footerText}</span>
                  <span className="font-mono">
                    출력일: {today} · Page {idx + 1} / {pages.length}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div id="print-report-root" className="hidden print-only p-6 bg-white text-slate-900">
      {/* Report Header */}
      <div className="flex items-center justify-between pb-3 mb-5 border-b-2 border-slate-900">
        <div className="flex items-center gap-3">
          {data.settings.showCiInHeader && data.settings.ciLogoDataUrl && (
            <img src={data.settings.ciLogoDataUrl} alt="CI" className="h-8 w-auto object-contain" />
          )}
          <div>
            <div className="text-lg font-bold tracking-tight">A.GEAR — {title}</div>
            {data.settings.ciName && (
              <div className="text-xs text-slate-500">{data.settings.ciName}</div>
            )}
          </div>
        </div>
        <div className="text-xs font-mono text-slate-500">출력일: {today}</div>
      </div>

      {(activeMenu === 'BASIC' || activeMenu === 'MFG') && (
        <div className="space-y-5">
          {(activeMenu === 'BASIC' ? data.basicItems : data.mfgItems).map((item, idx) => {
            const hasHtmlPages =
              (activeMenu === 'BASIC' || activeMenu === 'MFG') &&
              Array.isArray(item.htmlPages) &&
              item.htmlPages.length > 0;
            return (
              <div key={item.id} className="border border-slate-300 rounded p-4 break-inside-avoid">
                <div className="text-sm font-bold mb-2">
                  {idx + 1}.{' '}
                  {item.groupName?.trim() && (
                    <span className="text-slate-500 font-semibold mr-1.5">
                      [{item.groupName.trim()}]
                    </span>
                  )}
                  {item.title}
                </div>
                {hasHtmlPages ? (
                  <div className="space-y-4">
                    {item.htmlPages!.map((page, pIdx) => {
                      const safeHtml = sanitizeSlideHtml(page.html);
                      return (
                        <div
                          key={page.id}
                          className="border border-slate-200 rounded p-3 bg-white break-inside-avoid"
                        >
                          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 pb-1.5 mb-2 border-b border-slate-100">
                            <span>{page.title?.trim() || `Page ${pIdx + 1}`}</span>
                            <span className="font-mono">
                              {pIdx + 1} / {item.htmlPages!.length}
                            </span>
                          </div>
                          {safeHtml.trim() ? (
                            <div
                              className="agear-slide-html text-xs"
                              dangerouslySetInnerHTML={{ __html: safeHtml }}
                            />
                          ) : (
                            <p className="text-xs text-slate-400">(내용 없음)</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <>
                    {item.imageUrl && (
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        className="max-h-48 mb-3 border border-slate-200 rounded object-contain"
                      />
                    )}
                    <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700">
                      {item.content || '(내용 없음)'}
                    </pre>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      {activeMenu === 'SIM' && (simTab === 'summary' || simTab === 'parts') && (
        <table className="w-full text-xs border-collapse border border-slate-300">
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-slate-300 px-2 py-1.5 text-left">사업명</th>
              <th className="border border-slate-300 px-2 py-1.5 text-left">모듈명</th>
              <th className="border border-slate-300 px-2 py-1.5 text-left">부품번호</th>
              <th className="border border-slate-300 px-2 py-1.5 text-left">부품명 / 기어 구성</th>
              <th className="border border-slate-300 px-2 py-1.5 text-left">종류</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">모듈(m)</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">잇수(z)</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">피치원경(mm)</th>
              <th className="border border-slate-300 px-2 py-1.5 text-left">인풋 / 아웃풋</th>
            </tr>
          </thead>
          <tbody>
            {data.gears.flatMap((g) => {
              const elements = getPartGearElements(g);
              const ioText = formatIORoleLabel(g.ioInfo);
              return elements.map((el, eIdx) => {
                const calc = calculateGearMetrics(el.gearType, el.specs);
                return (
                  <tr key={`${g.id}-${el.id}`}>
                    <td className="border border-slate-300 px-2 py-1.5">{eIdx === 0 ? g.project : ''}</td>
                    <td className="border border-slate-300 px-2 py-1.5">{eIdx === 0 ? g.moduleName : ''}</td>
                    <td className="border border-slate-300 px-2 py-1.5 font-mono">
                      {eIdx === 0 ? g.partNumber || '-' : ''}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5">
                      <span className="font-semibold">{eIdx === 0 ? g.gearName : ''}</span>
                      {elements.length > 1 && (
                        <span className="ml-1 text-slate-600">[{el.label}]</span>
                      )}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5">{el.gearType}</td>
                    <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">{el.specs.module}</td>
                    <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">{el.specs.teeth}</td>
                    <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                      {calc.pitchDiameter.toFixed(3)}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-[11px]">
                      {eIdx === 0 ? ioText || '-' : ''}
                    </td>
                  </tr>
                );
              });
            })}
          </tbody>
        </table>
      )}

      {activeMenu === 'SIM' && simTab === 'design' && selectedGear && (
        <div className="space-y-4">
          <div className="text-sm font-bold">
            {selectedGear.project} · {selectedGear.moduleName} —{' '}
            {selectedGear.partNumber ? `[${selectedGear.partNumber}] ` : ''}
            {selectedGear.gearName}
          </div>
          {hasIOInfo(selectedGear.ioInfo) && (
            <div className="text-xs border border-slate-300 rounded px-2.5 py-1.5 bg-slate-50">
              <span className="font-bold">인풋 / 아웃풋: </span>
              <span>{formatIORoleLabel(selectedGear.ioInfo)}</span>
            </div>
          )}
          {getPartGearElements(selectedGear).map((el, idx, arr) => (
            <div key={el.id} className="space-y-1.5 break-inside-avoid">
              {arr.length > 1 && (
                <div className="text-xs font-bold text-slate-700">
                  기어 #{idx + 1}: {el.label} ({el.gearType})
                </div>
              )}
              <table className="w-full text-xs border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 px-2 py-1.5 text-left">기호</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">항목</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">mm / deg</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">inch</th>
                  </tr>
                </thead>
                <tbody>
                  {calculateGearMetrics(el.gearType, el.specs).summaryRows.map((r) => (
                    <tr key={r.symbol}>
                      <td className="border border-slate-300 px-2 py-1 font-mono">{r.symbol}</td>
                      <td className="border border-slate-300 px-2 py-1">{r.label}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-mono">{r.valueMm}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-mono">{r.valueIn || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      {activeMenu === 'SIM' && simTab === 'heat' && (() => {
        const shapeMap = new Map<string, string>();
        (data.shapes || []).forEach((s) => {
          if (s.id && s.dataUrl) shapeMap.set(s.id, s.dataUrl);
        });
        const targetGears = selectedGear ? [selectedGear] : data.gears;
        const resolvedPinStyle = resolvePinStyleSettings(data.settings.pinStyleSettings);
        const fmtDelta = (val: number | null, unit: 'mm' | 'μm') => {
          if (val === null || !Number.isFinite(val)) return '-';
          const fixed = Math.abs(val) < 1e-9 ? '0' : val.toFixed(unit === 'mm' ? 3 : 1);
          return val > 0 ? `+${fixed}` : fixed;
        };

        return (
          <div className="space-y-6">
            <style>{`@media print { .ht-print-pin { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
            {targetGears.map((g) => {
              const productImgSrc =
                g.productImageUrl || (g.productImageId ? shapeMap.get(g.productImageId) : '') || '';
              const drawingImgSrc =
                g.heatImageUrl || (g.heatImageId ? shapeMap.get(g.heatImageId) : '') || '';
              const firstEl = getPartGearElements(g)[0];
              const specLine = firstEl
                ? `${firstEl.gearType} · m=${firstEl.specs.module} · z=${firstEl.specs.teeth} · PCD ${calculateGearMetrics(firstEl.gearType, firstEl.specs).pitchDiameter.toFixed(2)}`
                : g.gearType;

              const orderMap = new Map<string, typeof g.heatEntries>();
              const orderKeys: string[] = [];
              g.heatEntries.forEach((entry) => {
                const key = (entry.batchNo || '').trim();
                if (!orderMap.has(key)) {
                  orderMap.set(key, []);
                  orderKeys.push(key);
                }
                orderMap.get(key)!.push(entry);
              });

              const firstOrderItems = orderKeys.length > 0 ? orderMap.get(orderKeys[0]) || [] : [];
              const pinnedForDrawing = firstOrderItems
                .map((entry, idx) => ({
                  entry,
                  pinCode: (entry.pinNo || '').trim() || String(idx + 1),
                }))
                .filter(
                  (x) =>
                    typeof x.entry.pinX === 'number' &&
                    Number.isFinite(x.entry.pinX) &&
                    typeof x.entry.pinY === 'number' &&
                    Number.isFinite(x.entry.pinY)
                );

              return (
                <div key={g.id} className="space-y-4">
                  {/* Top Part Summary + Product Image + Drawing with Pins */}
                  <div className="grid grid-cols-12 gap-3 border border-slate-300 rounded p-3 break-inside-avoid">
                    <div className={drawingImgSrc ? 'col-span-7 flex gap-3 items-start' : 'col-span-12 flex gap-3 items-start'}>
                      {productImgSrc && (
                        <div className="w-20 h-20 shrink-0 border border-slate-300 rounded bg-white p-1 flex items-center justify-center">
                          <img
                            src={productImgSrc}
                            alt={`${g.gearName} 제품 이미지`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain"
                          />
                        </div>
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="text-sm font-bold text-slate-900">
                          {g.gearName}
                          {g.partNumber ? (
                            <span className="ml-1.5 font-mono text-xs font-semibold text-slate-600">
                              / {g.partNumber}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-slate-600">
                          {g.project} · {g.moduleName} · 오더 {orderKeys.length}건
                        </div>
                        <div className="text-[11px] font-mono text-slate-600">{specLine}</div>
                        {hasIOInfo(g.ioInfo) && (
                          <div className="text-[11px] text-slate-600">
                            {formatIORoleLabel(g.ioInfo)}
                          </div>
                        )}
                      </div>
                    </div>

                    {drawingImgSrc && (
                      <div className="col-span-5 flex justify-end">
                        <div className="relative w-44 h-44 border border-slate-300 rounded bg-white overflow-hidden">
                          <img
                            src={drawingImgSrc}
                            alt={`${g.gearName} 측정 위치 도면`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain"
                          />
                          <svg
                            viewBox="0 0 100 100"
                            preserveAspectRatio="none"
                            className="absolute inset-0 w-full h-full pointer-events-none"
                          >
                            {pinnedForDrawing.map(({ entry }) => {
                              if (!hasPinLeaderCoords(entry)) return null;
                              return (
                                <PinLeaderSvgLine
                                  key={`leader-${entry.id}`}
                                  x1={entry.pinX!}
                                  y1={entry.pinY!}
                                  x2={entry.pinTargetX!}
                                  y2={entry.pinTargetY!}
                                  styleSettings={resolvedPinStyle}
                                  context="print"
                                  isAlert={entry.pinAlert === true}
                                />
                              );
                            })}
                          </svg>
                          {pinnedForDrawing.map(({ entry, pinCode }) => (
                            <div
                              key={entry.id}
                              style={{ left: `${entry.pinX}%`, top: `${entry.pinY}%` }}
                              className="ht-print-pin absolute -translate-x-1/2 -translate-y-1/2"
                            >
                              <PinBadgeVisual
                                label={pinCode}
                                styleSettings={resolvedPinStyle}
                                context="print"
                                isAlert={entry.pinAlert === true}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Per-Order Measurement Tables */}
                  {orderKeys.length === 0 ? (
                    <div className="border border-slate-300 rounded p-4 text-center text-xs text-slate-500">
                      등록된 열처리 측정 오더가 없습니다.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {orderKeys.map((orderKey, oIdx) => {
                        const items = orderMap.get(orderKey) || [];
                        const changeNote =
                          items.find((it) => (it.changeNote || '').trim())?.changeNote?.trim() || '';
                        return (
                          <div key={orderKey || `ord-${oIdx}`} className="break-inside-avoid">
                            <div className="flex items-center justify-between gap-3 px-2.5 py-1.5 bg-slate-100 border border-b-0 border-slate-300 text-xs">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-mono font-bold text-slate-900">
                                  {orderKey || `오더 ${oIdx + 1}`}
                                </span>
                                {changeNote && (
                                  <span className="text-slate-700 truncate">
                                    · <span className="font-semibold">변경사항:</span> {changeNote}
                                  </span>
                                )}
                              </div>
                              <span className="font-mono text-[11px] text-slate-500 shrink-0">
                                {items.length}항목
                              </span>
                            </div>
                            <table className="w-full text-[11px] border-collapse border border-slate-300">
                              <thead>
                                <tr className="bg-slate-50">
                                  <th className="border border-slate-300 px-1.5 py-1 text-center w-9">핀</th>
                                  <th className="border border-slate-300 px-2 py-1 text-left">측정 항목</th>
                                  <th className="border border-slate-300 px-1.5 py-1 text-center w-12">단위</th>
                                  <th className="border border-slate-300 px-1.5 py-1 text-right w-16">열처리 전</th>
                                  <th className="border border-slate-300 px-1.5 py-1 text-right w-16">열처리 후</th>
                                  <th className="border border-slate-300 px-1.5 py-1 text-right w-16">가공 후</th>
                                  <th className="border border-slate-300 px-1.5 py-1 text-right w-16">ΔHT</th>
                                  <th className="border border-slate-300 px-1.5 py-1 text-right w-16">Δ가공</th>
                                  <th className="border border-slate-300 px-1.5 py-1 text-right w-16">Δ총합</th>
                                </tr>
                              </thead>
                              <tbody>
                                {items.map((h, idx) => {
                                  const b = h.beforeHT === '' ? null : Number(h.beforeHT);
                                  const a = h.afterHT === '' ? null : Number(h.afterHT);
                                  const m = h.afterMachining === '' ? null : Number(h.afterMachining);
                                  const dHT = b !== null && a !== null ? a - b : null;
                                  const dMach = a !== null && m !== null ? m - a : null;
                                  const dTot = b !== null && m !== null ? m - b : null;
                                  const pinCode = (h.pinNo || '').trim() || String(idx + 1);
                                  return (
                                    <tr key={h.id}>
                                      <td className="border border-slate-300 px-1.5 py-1 text-center">
                                        <span className="ht-print-pin inline-flex items-center justify-center">
                                          <PinBadgeVisual
                                            label={pinCode}
                                            styleSettings={resolvedPinStyle}
                                            context="print"
                                            isAlert={h.pinAlert === true}
                                          />
                                        </span>
                                      </td>
                                      <td className="border border-slate-300 px-2 py-1 font-medium">
                                        {h.label}
                                      </td>
                                      <td className="border border-slate-300 px-1.5 py-1 text-center font-mono">
                                        {h.unit}
                                      </td>
                                      <td className="border border-slate-300 px-1.5 py-1 text-right font-mono">
                                        {b !== null ? b.toFixed(h.unit === 'mm' ? 3 : 1) : '-'}
                                      </td>
                                      <td className="border border-slate-300 px-1.5 py-1 text-right font-mono">
                                        {a !== null ? a.toFixed(h.unit === 'mm' ? 3 : 1) : '-'}
                                      </td>
                                      <td className="border border-slate-300 px-1.5 py-1 text-right font-mono">
                                        {m !== null ? m.toFixed(h.unit === 'mm' ? 3 : 1) : '-'}
                                      </td>
                                      <td className="border border-slate-300 px-1.5 py-1 text-right font-mono font-semibold">
                                        {fmtDelta(dHT, h.unit)}
                                      </td>
                                      <td className="border border-slate-300 px-1.5 py-1 text-right font-mono font-semibold">
                                        {fmtDelta(dMach, h.unit)}
                                      </td>
                                      <td className="border border-slate-300 px-1.5 py-1 text-right font-mono font-bold">
                                        {fmtDelta(dTot, h.unit)}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })()}

      {activeMenu === 'SIM' && simTab === 'comp' && (
        <table className="w-full text-xs border-collapse border border-slate-300">
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-slate-300 px-2 py-1 text-left">부품번호</th>
              <th className="border border-slate-300 px-2 py-1 text-left">부품명</th>
              <th className="border border-slate-300 px-2 py-1 text-left">항목</th>
              <th className="border border-slate-300 px-2 py-1 text-right">PIN DIA</th>
              <th className="border border-slate-300 px-2 py-1 text-right">이두께</th>
              <th className="border border-slate-300 px-2 py-1 text-right">오버핀 (MOP)</th>
            </tr>
          </thead>
          <tbody>
            {data.gears.flatMap((g) =>
              g.compEntries.map((c) => (
                <tr key={c.id}>
                  <td className="border border-slate-300 px-2 py-1 font-mono">{g.partNumber || '-'}</td>
                  <td className="border border-slate-300 px-2 py-1">{g.gearName}</td>
                  <td className="border border-slate-300 px-2 py-1">{c.label}</td>
                  <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                    {c.pinDiaMm.toFixed(4)} mm ({mmToIn(c.pinDiaMm).toFixed(5)} in)
                  </td>
                  <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                    {c.toothThicknessMm.toFixed(4)} mm ({mmToIn(c.toothThicknessMm).toFixed(5)} in)
                  </td>
                  <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                    {c.mopMm.toFixed(4)} mm ({mmToIn(c.mopMm).toFixed(5)} in)
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      )}

      {activeMenu === 'SIM' && simTab === 'tool' && (() => {
        const allTools = data.gears.flatMap((g) =>
          (g.toolDesigns ?? []).map((t) => ({ gear: g, tool: t }))
        );
        if (allTools.length === 0) {
          return (
            <div className="p-8 border border-slate-300 text-center text-sm text-slate-600">
              등록된 공구설계 항목이 없습니다. (GENERATING · FORM)
            </div>
          );
        }
        return (
          <table className="w-full text-xs border-collapse border border-slate-300">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 px-2 py-1.5 text-left">공구방식</th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">공구명</th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">연동 부품 / 기어</th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">가공 구분 / STOCK</th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">주요 재원</th>
              </tr>
            </thead>
            <tbody>
              {allTools.map(({ gear, tool }) => (
                <tr key={tool.id}>
                  <td className="border border-slate-300 px-2 py-1 font-mono font-semibold">
                    {tool.toolType}
                  </td>
                  <td className="border border-slate-300 px-2 py-1 font-semibold">
                    {tool.toolName}
                  </td>
                  <td className="border border-slate-300 px-2 py-1">
                    {gear.partNumber ? `[${gear.partNumber}] ` : ''}
                    {gear.gearName} ({tool.linkedGear.elementLabel})
                  </td>
                  <td className="border border-slate-300 px-2 py-1 font-mono">
                    {tool.hobSpecs
                      ? tool.hobSpecs.cutType === 'roughing'
                        ? `황삭 (STOCK ${tool.hobSpecs.stockPerFlank.toFixed(3)} mm)`
                        : '완성'
                      : '-'}
                  </td>
                  <td className="border border-slate-300 px-2 py-1 font-mono">
                    {tool.hobSpecs
                      ? `m=${tool.hobSpecs.module}, α=${tool.hobSpecs.pressureAngle}°, ØD=${tool.hobSpecs.outerDia}, 조수=${tool.hobSpecs.starts}, ha0=${tool.hobSpecs.hobAddendum}, hf0=${tool.hobSpecs.hobDedendum}`
                      : tool.note || `m=${tool.linkedGear.module}, z=${tool.linkedGear.teeth}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        );
      })()}

      {activeMenu === 'REF' && (
        <div className="space-y-4">
          {data.refItems.map((ref) => (
            <div key={ref.id} className="border border-slate-300 rounded p-3 break-inside-avoid">
              <div className="text-xs font-mono text-slate-500">{ref.code} · {ref.category}</div>
              <div className="text-sm font-bold mt-0.5 mb-1.5">{ref.title}</div>
              <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700">{ref.content}</pre>
            </div>
          ))}
        </div>
      )}

      {activeMenu === 'SET' && (
        <div className="text-xs space-y-3">
          <div>등록 사업 수: {data.projects.length}개</div>
          <div>등록 모듈 수: {data.modules.length}개</div>
          <div>저장된 형상 이미지: {data.shapes.length}개</div>
        </div>
      )}
    </div>
  );
};
