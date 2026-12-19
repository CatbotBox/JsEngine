export interface TreeNode<Item> {
    readonly item: Item;
    readonly children: TreeNode<Item>[];
}

export interface TreeRow<Key> {
    readonly key: Key;
    readonly depth: number;
    readonly hasChildren: boolean;
    readonly expanded: boolean;
    readonly parentRow: number;
}

export interface TreeRows<Key> {
    readonly rows: readonly TreeRow<Key>[];
    readonly hiddenCount: number;
}

export interface TreeShape<Node, Key> {
    childrenOf(node: Node): readonly Node[];
    keyOf(node: Node): Key;
}

export interface TreeFlattening<Key> {
    isCollapsed(key: Key): boolean;
    matches?(key: Key): boolean;
    readonly rowLimit: number;
}

export const NO_PARENT_ROW = -1;
export const UNLIMITED_TREE_ROWS = Infinity;

const ROOT_DEPTH = 0;
const NO_PARENT_VISIT = -1;
const NOTHING_COLLAPSED = (): boolean => false;
const SKIPPING_COLLAPSED = false;

interface TreeVisit<Node> {
    readonly node: Node;
    readonly depth: number;
    readonly parentVisit: number;
    readonly underCollapsed: boolean;
}

function markReachable<Item>(roots: readonly TreeNode<Item>[], reached: Set<TreeNode<Item>>): void {
    const pending = [...roots];
    while (pending.length > 0) {
        const node = pending.pop()!;
        if (reached.has(node)) continue;
        reached.add(node);
        pending.push(...node.children);
    }
}

export function treeNodeShape<Item, Key>(keyOf: (item: Item) => Key): TreeShape<TreeNode<Item>, Key> {
    return {childrenOf: node => node.children, keyOf: node => keyOf(node.item)};
}

export function buildTree<Item, Key>(
    items: readonly Item[],
    keyOf: (item: Item) => Key,
    parentOf: (item: Item) => Key | null,
    siblingIndexOf: (item: Item) => number,
): TreeNode<Item>[] {
    const nodes = new Map<Key, TreeNode<Item>>();
    for (const item of items) nodes.set(keyOf(item), {item, children: []});
    const parentNodeOf = (item: Item): TreeNode<Item> | undefined => {
        const parent = parentOf(item);
        return parent === null || parent === keyOf(item) ? undefined : nodes.get(parent);
    };
    const bySiblingIndex = (a: TreeNode<Item>, b: TreeNode<Item>): number => siblingIndexOf(a.item) - siblingIndexOf(b.item);
    const roots: TreeNode<Item>[] = [];
    for (const item of items) {
        const node = nodes.get(keyOf(item))!;
        const parent = parentNodeOf(item);
        if (parent === undefined) roots.push(node);
        else parent.children.push(node);
    }
    roots.sort(bySiblingIndex);
    for (const node of nodes.values()) node.children.sort(bySiblingIndex);
    const reached = new Set<TreeNode<Item>>();
    markReachable(roots, reached);
    for (const item of items) {
        const node = nodes.get(keyOf(item))!;
        if (reached.has(node)) continue;
        const siblings = parentNodeOf(item)!.children;
        siblings.splice(siblings.indexOf(node), 1);
        roots.push(node);
        markReachable([node], reached);
    }
    return roots;
}

function preorder<Node, Key>(roots: readonly Node[], shape: TreeShape<Node, Key>, isCollapsed: (key: Key) => boolean, visitsCollapsed: boolean): TreeVisit<Node>[] {
    const visits: TreeVisit<Node>[] = [];
    const pending: TreeVisit<Node>[] = [];
    for (let i = roots.length - 1; i >= 0; i--) pending.push({node: roots[i], depth: ROOT_DEPTH, parentVisit: NO_PARENT_VISIT, underCollapsed: false});
    while (pending.length > 0) {
        const visit = pending.pop()!;
        const index = visits.length;
        visits.push(visit);
        const hidesChildren = visit.underCollapsed || isCollapsed(shape.keyOf(visit.node));
        if (hidesChildren && !visitsCollapsed) continue;
        const children = shape.childrenOf(visit.node);
        for (let i = children.length - 1; i >= 0; i--) {
            pending.push({node: children[i], depth: visit.depth + 1, parentVisit: index, underCollapsed: hidesChildren});
        }
    }
    return visits;
}

export function flattenTree<Node, Key>(roots: readonly Node[], shape: TreeShape<Node, Key>, flattening: TreeFlattening<Key>): TreeRows<Key> {
    const matches = flattening.matches;
    const searching = matches !== undefined;
    const visits = preorder(roots, shape, flattening.isCollapsed, searching);
    const shown = visits.map(visit => searching ? matches(shape.keyOf(visit.node)) : !visit.underCollapsed);
    if (searching) {
        for (let i = visits.length - 1; i >= 0; i--) {
            const parentVisit = visits[i].parentVisit;
            if (shown[i] && parentVisit !== NO_PARENT_VISIT) shown[parentVisit] = true;
        }
        for (let i = 0; i < visits.length; i++) if (visits[i].underCollapsed) shown[i] = false;
    }
    const rows: TreeRow<Key>[] = [];
    const rowOfVisit: number[] = [];
    let hiddenCount = 0;
    for (let i = 0; i < visits.length; i++) {
        rowOfVisit.push(NO_PARENT_ROW);
        if (!shown[i]) continue;
        const {node, depth, parentVisit} = visits[i];
        const key = shape.keyOf(node);
        const hasChildren = shape.childrenOf(node).length > 0;
        const expanded = hasChildren && !flattening.isCollapsed(key);
        if (rows.length >= flattening.rowLimit) {
            hiddenCount++;
            continue;
        }
        rowOfVisit[i] = rows.length;
        rows.push({key, depth, hasChildren, expanded, parentRow: parentVisit === NO_PARENT_VISIT ? NO_PARENT_ROW : rowOfVisit[parentVisit]});
    }
    return {rows, hiddenCount};
}

export function preorderKeys<Node, Key>(roots: readonly Node[], shape: TreeShape<Node, Key>): Key[] {
    return preorder(roots, shape, NOTHING_COLLAPSED, SKIPPING_COLLAPSED).map(visit => shape.keyOf(visit.node));
}
