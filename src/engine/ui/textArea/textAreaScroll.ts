const ROW_EPSILON_UNITS = 1e-4;
const MIN_VISIBLE_ROWS = 1;

export function wholeRowsIn(heightUnits: number): number {
    return Math.max(MIN_VISIBLE_ROWS, Math.floor(heightUnits + ROW_EPSILON_UNITS));
}

export function clampedScrollRows(scrollRows: number, lineCount: number, visibleRows: number): number {
    return Math.max(0, Math.min(scrollRows, lineCount - visibleRows));
}

export function revealedScrollRows(scrollRows: number, caretLine: number, lineCount: number, visibleRows: number): number {
    const clamped = clampedScrollRows(scrollRows, lineCount, visibleRows);
    if (caretLine < clamped) return caretLine;
    if (caretLine >= clamped + visibleRows) return caretLine - visibleRows + 1;
    return clamped;
}
