import React from 'react';

export interface ExcelCellCoord {
  grid: string;
  row: number;
  col: number;
}

/**
 * Returns HTML data attributes to register an <input> as an Excel-navigable cell.
 */
export function excelCellAttrs(
  coord?: ExcelCellCoord
): Record<string, string | number | undefined> {
  if (!coord) return {};
  return {
    'data-excel-grid': coord.grid,
    'data-excel-row': coord.row,
    'data-excel-col': coord.col,
  };
}

/**
 * Moves focus from `current` input to the adjacent focusable cell in the same `data-excel-grid`.
 * Automatically skips missing/read-only/disabled cells along the movement axis.
 */
export function navigateExcelCell(
  current: HTMLInputElement,
  dir: 'up' | 'down' | 'left' | 'right'
): boolean {
  const grid = current.dataset.excelGrid;
  if (!grid) return false;

  const curRow = Number(current.dataset.excelRow);
  const curCol = Number(current.dataset.excelCol);
  if (!Number.isFinite(curRow) || !Number.isFinite(curCol)) return false;

  const scopeRoot: ParentNode =
    current.closest('[data-excel-scope]') ?? document;

  const allInputs = Array.from(
    scopeRoot.querySelectorAll<HTMLInputElement>(
      `input[data-excel-grid="${CSS.escape(grid)}"]:not(:disabled)`
    )
  ).filter((el) => {
    if (el === current) return false;
    if (el.readOnly) return false;
    // Skip hidden inputs
    return el.offsetParent !== null;
  });

  if (allInputs.length === 0) return false;

  const parsed = allInputs
    .map((el) => ({
      el,
      row: Number(el.dataset.excelRow),
      col: Number(el.dataset.excelCol),
    }))
    .filter((item) => Number.isFinite(item.row) && Number.isFinite(item.col));

  let candidate: { el: HTMLInputElement; row: number; col: number } | undefined;

  if (dir === 'down') {
    const sameColBelow = parsed
      .filter((p) => p.col === curCol && p.row > curRow)
      .sort((a, b) => a.row - b.row);
    candidate = sameColBelow[0];
  } else if (dir === 'up') {
    const sameColAbove = parsed
      .filter((p) => p.col === curCol && p.row < curRow)
      .sort((a, b) => b.row - a.row);
    candidate = sameColAbove[0];
  } else if (dir === 'right') {
    const sameRowRight = parsed
      .filter((p) => p.row === curRow && p.col > curCol)
      .sort((a, b) => a.col - b.col);
    candidate = sameRowRight[0];
  } else if (dir === 'left') {
    const sameRowLeft = parsed
      .filter((p) => p.row === curRow && p.col < curCol)
      .sort((a, b) => b.col - a.col);
    candidate = sameRowLeft[0];
  }

  if (!candidate) return false;

  candidate.el.focus();
  candidate.el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  window.requestAnimationFrame(() => {
    try {
      candidate!.el.select();
    } catch {
      // ignore non-selectable input types
    }
  });
  return true;
}

/**
 * Handles Excel-style keyboard navigation (ArrowUp/ArrowDown/Enter/Shift+Enter/ArrowLeft/ArrowRight)
 * for any <input> tagged with `data-excel-grid`, `data-excel-row`, `data-excel-col`.
 *
 * Returns true if the event was handled and caller should skip default key handling.
 */
export function handleExcelGridKeyDown(
  e: React.KeyboardEvent<HTMLInputElement>
): boolean {
  const el = e.currentTarget;
  if (!el.dataset.excelGrid) return false;
  if (e.nativeEvent.isComposing) return false;
  if (e.ctrlKey || e.metaKey || e.altKey) return false;

  if (e.key === 'ArrowDown') {
    e.preventDefault();
    navigateExcelCell(el, 'down');
    return true;
  }

  if (e.key === 'ArrowUp') {
    e.preventDefault();
    navigateExcelCell(el, 'up');
    return true;
  }

  if (e.key === 'Tab') {
    const movedSameRow = navigateExcelCell(el, e.shiftKey ? 'left' : 'right');
    if (movedSameRow) {
      e.preventDefault();
      return true;
    }
    const grid = el.dataset.excelGrid;
    const curRow = Number(el.dataset.excelRow);
    const curCol = Number(el.dataset.excelCol);
    if (grid && Number.isFinite(curRow) && Number.isFinite(curCol)) {
      const scopeRoot: ParentNode = el.closest('[data-excel-scope]') ?? document;
      const ordered = Array.from(
        scopeRoot.querySelectorAll<HTMLInputElement>(
          `input[data-excel-grid="${CSS.escape(grid)}"]:not(:disabled)`
        )
      )
        .filter((node) => !node.readOnly && node.offsetParent !== null)
        .map((node) => ({
          el: node,
          row: Number(node.dataset.excelRow),
          col: Number(node.dataset.excelCol),
        }))
        .filter((item) => Number.isFinite(item.row) && Number.isFinite(item.col))
        .sort((a, b) => (a.row !== b.row ? a.row - b.row : a.col - b.col));

      const idx = ordered.findIndex((item) => item.el === el);
      const next = e.shiftKey ? ordered[idx - 1] : ordered[idx + 1];
      if (next) {
        e.preventDefault();
        next.el.focus();
        next.el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        window.requestAnimationFrame(() => {
          try {
            next.el.select();
          } catch {
            // ignore non-selectable input types
          }
        });
        return true;
      }
    }
    return false;
  }

  if (e.key === 'Enter') {
    e.preventDefault();
    const moved = navigateExcelCell(el, e.shiftKey ? 'up' : 'down');
    if (!moved) {
      el.blur();
    }
    return true;
  }

  if (e.key === 'ArrowRight') {
    const val = el.value;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const atRightBoundary =
      val.length === 0 ||
      (start === 0 && end === val.length) ||
      (start === val.length && end === val.length);
    if (atRightBoundary) {
      const moved = navigateExcelCell(el, 'right');
      if (moved) {
        e.preventDefault();
        return true;
      }
    }
    return false;
  }

  if (e.key === 'ArrowLeft') {
    const val = el.value;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const atLeftBoundary =
      val.length === 0 ||
      (start === 0 && end === val.length) ||
      (start === 0 && end === 0);
    if (atLeftBoundary) {
      const moved = navigateExcelCell(el, 'left');
      if (moved) {
        e.preventDefault();
        return true;
      }
    }
    return false;
  }

  return false;
}
