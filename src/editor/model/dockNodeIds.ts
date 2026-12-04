import {dockNodes} from "../../engine/ui/dock/dockLayout";
import type {DockLayout} from "../../engine/ui/dock/dockLayout";

const ID_NUMBER = /-(\d+)$/;
const NO_ID_NUMBER = 0;

function usedDockIds(layout: DockLayout): Set<string> {
    const roots = [layout.root, ...layout.floating.map(window => window.root)];
    return new Set([...roots.flatMap(root => dockNodes(root).map(node => node.id)), ...layout.floating.map(window => window.id), ...layout.closed.map(entry => entry.stack)]);
}

function idNumberOf(id: string): number {
    return Number(ID_NUMBER.exec(id)?.[1] ?? NO_ID_NUMBER);
}

export function unusedDockId(layout: DockLayout, preferred: string, prefix: string): string {
    const used = usedDockIds(layout);
    if (!used.has(preferred)) return preferred;
    let next = Math.max(NO_ID_NUMBER, ...[...used].map(idNumberOf)) + 1;
    while (used.has(`${prefix}-${next}`)) next++;
    return `${prefix}-${next}`;
}
