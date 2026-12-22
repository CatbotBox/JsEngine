export interface TextRow {
    readonly left: string;
    readonly right: string;
}

const COLUMN_GAP = 2;

function widestLength(lines: readonly string[]): number {
    let width = 0;
    for (const line of lines) width = Math.max(width, line.length);
    return width;
}

export function evenLines(lines: readonly string[]): string[] {
    const width = widestLength(lines);
    return lines.map(line => line.padEnd(width));
}

export function columnLines(rows: readonly TextRow[], minLeftColumns: number): string[] {
    const columns = Math.max(minLeftColumns, widestLength(rows.map(row => row.left)) + COLUMN_GAP);
    return evenLines(rows.map(row => row.left.padEnd(columns) + row.right));
}
