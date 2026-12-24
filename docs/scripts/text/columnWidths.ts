export interface ColumnNeed {
    readonly least: number;
    readonly wanted: number;
}

function sum(values: readonly number[]): number {
    return values.reduce((total, value) => total + value, 0);
}

export function columnWidths(needs: readonly ColumnNeed[], columns: number, gap: number): readonly number[] | undefined {
    const room = columns - gap * (needs.length - 1);
    const least = sum(needs.map(need => need.least)), wanted = sum(needs.map(need => need.wanted));
    if (wanted <= room) return needs.map(need => Math.ceil(need.wanted));
    if (least > room) return undefined;
    const share = (room - least) / (wanted - least);
    return needs.map(need => Math.floor(need.least + (need.wanted - need.least) * share));
}
