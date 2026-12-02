export type SiblingKey<Key> = Key | null;

export type SiblingLists<Key> = Map<SiblingKey<Key>, Key[]>;

export type ReadonlySiblingLists<Key> = ReadonlyMap<SiblingKey<Key>, readonly Key[]>;

export type ParentLookup<Key> = (key: Key) => Key | null | undefined;

export interface HierarchyLink<Key> {
    readonly entity: Key;
    readonly parent: Key | null;
    readonly siblingIndex: number;
}

export type UiDropZone = "before" | "onto" | "after";

export const UI_DROP_ZONES: Readonly<Record<UiDropZone, UiDropZone>> = {before: "before", onto: "onto", after: "after"};

export interface DropTarget<Key> {
    readonly parent: Key | null;
    readonly before: Key | null;
}

export interface DropRow<Key> {
    readonly entity: Key;
    readonly parent: Key | null;
    readonly expandedWithChildren: boolean;
}

export interface PlannedMove<Key> {
    readonly entity: Key;
    readonly parent: Key | null;
    readonly siblingIndex: number;
}

export interface MovePlan<Key> {
    readonly moves: readonly PlannedMove<Key>[];
    readonly before: SiblingLists<Key>;
    readonly after: SiblingLists<Key>;
}

export const DROP_EDGE_FRACTION = 0.25;
export const UNPARENT_TARGET: DropTarget<never> = {parent: null, before: null};

const NOT_FOUND = -1;

export function siblingListsOf<Key>(links: readonly HierarchyLink<Key>[]): SiblingLists<Key> {
    const grouped = new Map<SiblingKey<Key>, {readonly link: HierarchyLink<Key>, readonly order: number}[]>();
    links.forEach((link, order) => {
        const key = link.parent === link.entity ? null : link.parent;
        let group = grouped.get(key);
        if (group === undefined) grouped.set(key, group = []);
        group.push({link, order});
    });
    const lists: SiblingLists<Key> = new Map();
    for (const [key, group] of grouped) {
        group.sort((a, b) => (a.link.siblingIndex - b.link.siblingIndex) || (a.order - b.order));
        lists.set(key, group.map(item => item.link.entity));
    }
    return lists;
}

export function parentLookupOf<Key>(links: readonly HierarchyLink<Key>[]): ParentLookup<Key> {
    const parents = new Map<Key, Key | null>();
    for (const link of links) parents.set(link.entity, link.parent === link.entity ? null : link.parent);
    return entity => parents.get(entity);
}

export function isWithinSubtrees<Key>(entity: Key, roots: ReadonlySet<Key>, parentOf: ParentLookup<Key>): boolean {
    const visited = new Set<Key>();
    for (let current: Key | null | undefined = entity; current !== null && current !== undefined && !visited.has(current); current = parentOf(current)) {
        if (roots.has(current)) return true;
        visited.add(current);
    }
    return false;
}

export function subtreeInListOrder<Key>(links: readonly HierarchyLink<Key>[], root: Key): Key[] {
    const parentOf = parentLookupOf(links);
    const roots = new Set([root]);
    return links.map(link => link.entity).filter(entity => isWithinSubtrees(entity, roots, parentOf));
}

export function siblingIndexIn<Key>(lists: ReadonlySiblingLists<Key>, parent: Key | null, entity: Key): number {
    return Math.max(0, (lists.get(parent) ?? []).indexOf(entity));
}

export function topmostKeys<Key>(keys: readonly Key[], parentOf: ParentLookup<Key>): Key[] {
    const listed = new Set(keys);
    const topmost: Key[] = [];
    for (const key of keys) {
        if (topmost.includes(key)) continue;
        const parent = parentOf(key);
        if (parent === null || parent === undefined || !isWithinSubtrees(parent, listed, parentOf)) topmost.push(key);
    }
    return topmost;
}

export function dropZoneAt(offsetPx: number, heightPx: number): UiDropZone {
    if (!(heightPx > 0)) return UI_DROP_ZONES.onto;
    const fraction = offsetPx / heightPx;
    if (fraction < DROP_EDGE_FRACTION) return UI_DROP_ZONES.before;
    if (fraction >= 1 - DROP_EDGE_FRACTION) return UI_DROP_ZONES.after;
    return UI_DROP_ZONES.onto;
}

function nextSibling<Key>(lists: ReadonlySiblingLists<Key>, parent: Key | null, entity: Key): Key | null {
    const siblings = lists.get(parent) ?? [];
    const index = siblings.indexOf(entity);
    return index === NOT_FOUND || index + 1 >= siblings.length ? null : siblings[index + 1];
}

export function dropTargetFor<Key>(row: DropRow<Key>, zone: UiDropZone, lists: ReadonlySiblingLists<Key>): DropTarget<Key> {
    switch (zone) {
        case "onto":
            return {parent: row.entity, before: null};
        case "before":
            return {parent: row.parent, before: row.entity};
        case "after":
            if (row.expandedWithChildren) return {parent: row.entity, before: (lists.get(row.entity) ?? [])[0] ?? null};
            return {parent: row.parent, before: nextSibling(lists, row.parent, row.entity)};
    }
}

export function isDropAllowed<Key>(target: DropTarget<Key>, dragged: ReadonlySet<Key>, parentOf: ParentLookup<Key>): boolean {
    if (dragged.size === 0) return false;
    return target.parent === null || !isWithinSubtrees(target.parent, dragged, parentOf);
}

export function cloneSiblingLists<Key>(lists: ReadonlySiblingLists<Key>): SiblingLists<Key> {
    const copy: SiblingLists<Key> = new Map();
    for (const [key, list] of lists) copy.set(key, [...list]);
    return copy;
}

function pickLists<Key>(lists: ReadonlySiblingLists<Key>, keys: ReadonlySet<SiblingKey<Key>>): SiblingLists<Key> {
    const picked: SiblingLists<Key> = new Map();
    for (const key of keys) picked.set(key, [...(lists.get(key) ?? [])]);
    return picked;
}

function keyHolding<Key>(lists: SiblingLists<Key>, entity: Key): SiblingKey<Key> | undefined {
    for (const [key, list] of lists) if (list.includes(entity)) return key;
    return undefined;
}

function listFor<Key>(lists: SiblingLists<Key>, key: SiblingKey<Key>): Key[] {
    let list = lists.get(key);
    if (list === undefined) lists.set(key, list = []);
    return list;
}

function firstNotDragged<Key>(lists: ReadonlySiblingLists<Key>, target: DropTarget<Key>, dragged: ReadonlySet<Key>): Key | null {
    let anchor = target.before;
    const siblings = lists.get(target.parent) ?? [];
    while (anchor !== null && dragged.has(anchor)) {
        const index = siblings.indexOf(anchor);
        anchor = index === NOT_FOUND || index + 1 >= siblings.length ? null : siblings[index + 1];
    }
    return anchor;
}

export function planMoves<Key>(lists: ReadonlySiblingLists<Key>, dragged: readonly Key[], target: DropTarget<Key>): MovePlan<Key> {
    const simulated = cloneSiblingLists(lists);
    const draggedSet = new Set(dragged);
    const affected = new Set<SiblingKey<Key>>([target.parent]);
    for (const entity of dragged) {
        const key = keyHolding(simulated, entity);
        if (key !== undefined) affected.add(key);
    }
    const before = pickLists(simulated, affected);
    const moves: PlannedMove<Key>[] = [];
    let anchor = firstNotDragged(lists, target, draggedSet);
    for (let k = dragged.length - 1; k >= 0; k--) {
        const entity = dragged[k];
        const fromKey = keyHolding(simulated, entity);
        const fromIndex = fromKey === undefined ? NOT_FOUND : simulated.get(fromKey)!.indexOf(entity);
        if (fromKey !== undefined) simulated.get(fromKey)!.splice(fromIndex, 1);
        const destination = listFor(simulated, target.parent);
        const anchorIndex = anchor === null ? NOT_FOUND : destination.indexOf(anchor);
        const index = anchorIndex === NOT_FOUND ? destination.length : anchorIndex;
        destination.splice(index, 0, entity);
        if (fromKey !== target.parent || fromIndex !== index) moves.push({entity, parent: target.parent, siblingIndex: index});
        anchor = entity;
    }
    return {moves, before, after: pickLists(simulated, affected)};
}

export function planRestore<Key>(current: ReadonlySiblingLists<Key>, target: ReadonlySiblingLists<Key>): PlannedMove<Key>[] {
    const simulated = cloneSiblingLists(current);
    const moves: PlannedMove<Key>[] = [];
    for (const [key, wanted] of target) {
        wanted.forEach((entity, index) => {
            const list = listFor(simulated, key);
            if (list[index] === entity) return;
            const holder = keyHolding(simulated, entity);
            if (holder !== undefined) {
                const held = simulated.get(holder)!;
                held.splice(held.indexOf(entity), 1);
            }
            const at = Math.min(index, list.length);
            list.splice(at, 0, entity);
            moves.push({entity, parent: key, siblingIndex: at});
        });
    }
    return moves;
}
