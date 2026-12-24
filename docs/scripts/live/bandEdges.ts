export type BandEdges = readonly number[];

const START = 0;
const END = 1;

export const ONE_BAND: BandEdges = [START, END];

export function equalBands(count: number): BandEdges {
    return Array.from({length: count + 1}, (_, index) => index / count);
}

export function onlyBand(count: number, band: number): BandEdges {
    return Array.from({length: count + 1}, (_, index) => index <= band ? START : END);
}

export function withDividerAt(edges: BandEdges, divider: number, part: number): BandEdges {
    const edge = divider + 1, moved = Math.max(edges[edge - 1], Math.min(edges[edge + 1], part));
    return edges.map((known, index) => index === edge ? moved : known);
}

export function betweenBands(from: BandEdges, to: BandEdges, part: number): BandEdges {
    return from.map((edge, index) => edge + (to[index] - edge) * part);
}
