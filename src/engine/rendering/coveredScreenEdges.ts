const UNCOVERED = 0;

export interface CoveredScreenEdges {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

export const NO_COVERED_SCREEN_EDGES: CoveredScreenEdges = {left: UNCOVERED, top: UNCOVERED, right: UNCOVERED, bottom: UNCOVERED};

export function sameCoveredEdges(first: CoveredScreenEdges, second: CoveredScreenEdges): boolean {
    return first.left === second.left && first.top === second.top && first.right === second.right && first.bottom === second.bottom;
}
