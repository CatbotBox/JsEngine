import type {TouchOverlayRect} from "./touchControlsDom";

const NOTHING_LEFT = "M0 0Z";

function endOf(start: number, size: number): number {
    return start + size;
}

function sortedEdges(edges: readonly number[], end: number): number[] {
    return [...new Set([0, end, ...edges.filter(edge => edge > 0 && edge < end)])].sort((a, b) => a - b);
}

export function areaWithoutHoles(widthPx: number, heightPx: number, holes: readonly TouchOverlayRect[]): TouchOverlayRect[] {
    const rows = sortedEdges(holes.flatMap(({top, height}) => [top, endOf(top, height)]), heightPx), left: TouchOverlayRect[] = [];
    for (let row = 0; row + 1 < rows.length; row++) {
        const top = rows[row], height = rows[row + 1] - top;
        const across = holes.filter(hole => hole.top < endOf(top, height) && endOf(hole.top, hole.height) > top).sort((a, b) => a.left - b.left);
        let from = 0;
        for (const hole of across) {
            if (hole.left > from) left.push({left: from, top, width: Math.min(hole.left, widthPx) - from, height});
            from = Math.max(from, endOf(hole.left, hole.width));
            if (from >= widthPx) break;
        }
        if (from < widthPx) left.push({left: from, top, width: widthPx - from, height});
    }
    return left;
}

export function clipPathOf(area: readonly TouchOverlayRect[]): string {
    const path = area.map(({left, top, width, height}) => `M${left} ${top}h${width}v${height}h${-width}Z`).join("");
    return `path("${path === "" ? NOTHING_LEFT : path}")`;
}
