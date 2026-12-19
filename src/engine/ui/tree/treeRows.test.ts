import {describe, expect, test} from "../../testing/harness";
import {buildTree, flattenTree, NO_PARENT_ROW, preorderKeys, treeNodeShape, UNLIMITED_TREE_ROWS} from "./treeRows";
import type {TreeFlattening, TreeNode, TreeRows} from "./treeRows";

interface Item {
    readonly key: number;
    readonly name: string;
    readonly parent: number | null;
    readonly siblingIndex: number;
}

interface NamedTree {
    readonly name: string;
    readonly children: readonly NamedTree[];
}

const MISSING_PARENT = 999;
const NOTHING_COLLAPSED: ReadonlySet<number> = new Set();
const KEY_SHAPE = treeNodeShape((item: Item) => item.key);

function item(key: number, name: string, parent: number | null, siblingIndex = 0): Item {
    return {key, name, parent, siblingIndex};
}

function tree(items: readonly Item[]): TreeNode<Item>[] {
    return buildTree(items, entry => entry.key, entry => entry.parent, entry => entry.siblingIndex);
}

function named(nodes: readonly TreeNode<Item>[]): NamedTree[] {
    return nodes.map(node => ({name: node.item.name, children: named(node.children)}));
}

function flattening(collapsed: ReadonlySet<number> = NOTHING_COLLAPSED, rowLimit = UNLIMITED_TREE_ROWS, matches?: (key: number) => boolean): TreeFlattening<number> {
    return {isCollapsed: key => collapsed.has(key), matches, rowLimit};
}

function shownRows(rows: TreeRows<number>): string[] {
    return rows.rows.map(row => `${row.depth}:${row.key}`);
}

describe("buildTree", () => {
    test("nests a flat list by parent, keeping list order among siblings with equal indices", () => {
        const roots = tree([item(1, "world", null), item(2, "camera", 1), item(3, "lens", 2), item(4, "light", 1), item(5, "hud", null)]);
        expect(named(roots)).toEqual([
            {name: "world", children: [{name: "camera", children: [{name: "lens", children: []}]}, {name: "light", children: []}]},
            {name: "hud", children: []},
        ]);
    });

    test("siblings and roots follow their sibling index", () => {
        const roots = tree([item(1, "late root", null, 1), item(2, "first root", null, 0), item(3, "b", 2, 1), item(4, "a", 2, 0)]);
        expect(named(roots)).toEqual([
            {name: "first root", children: [{name: "a", children: []}, {name: "b", children: []}]},
            {name: "late root", children: []},
        ]);
        expect(preorderKeys(roots, KEY_SHAPE)).toEqual([2, 4, 3, 1]);
    });

    test("a child listed before its parent still nests under it", () => {
        expect(named(tree([item(2, "child", 1), item(1, "parent", null)]))).toEqual([{name: "parent", children: [{name: "child", children: []}]}]);
    });

    test("orphans whose parent is not listed, and self-parented items, become roots", () => {
        expect(named(tree([item(1, "orphan", MISSING_PARENT), item(2, "self", 2), item(3, "root", null)])).map(node => node.name)).toEqual(["orphan", "self", "root"]);
    });

    test("a parent cycle is cut so every item is shown exactly once", () => {
        const roots = tree([item(1, "a", 2), item(2, "b", 1), item(3, "c", 1)]);
        expect(named(roots)).toEqual([{name: "a", children: [{name: "b", children: []}, {name: "c", children: []}]}]);
        expect(shownRows(flattenTree(roots, KEY_SHAPE, flattening()))).toEqual(["0:1", "1:2", "1:3"]);
    });
});

describe("flattenTree", () => {
    const roots = tree([item(1, "world", null), item(2, "camera", 1), item(3, "lens", 2), item(4, "light", 1, 1), item(5, "hud", null, 1)]);

    test("lists the tree depth first with each row's depth, whether it has children and its parent's row", () => {
        const rows = flattenTree(roots, KEY_SHAPE, flattening());
        expect(shownRows(rows)).toEqual(["0:1", "1:2", "2:3", "1:4", "0:5"]);
        expect(rows.rows.map(row => row.hasChildren)).toEqual([true, true, false, false, false]);
        expect(rows.rows.map(row => row.expanded)).toEqual([true, true, false, false, false]);
        expect(rows.rows.map(row => row.parentRow)).toEqual([NO_PARENT_ROW, 0, 1, 0, NO_PARENT_ROW]);
        expect(rows.hiddenCount).toBe(0);
    });

    test("a collapsed node hides its subtree and reports itself collapsed", () => {
        const rows = flattenTree(roots, KEY_SHAPE, flattening(new Set([2])));
        expect(shownRows(rows)).toEqual(["0:1", "1:2", "1:4", "0:5"]);
        expect([rows.rows[1].hasChildren, rows.rows[1].expanded, rows.rows[2].parentRow]).toEqual([true, false, 0]);
        expect(shownRows(flattenTree(roots, KEY_SHAPE, flattening(new Set([1]))))).toEqual(["0:1", "0:5"]);
    });

    test("a search keeps the ancestors of every match and shows them expanded", () => {
        const rows = flattenTree(roots, KEY_SHAPE, flattening(NOTHING_COLLAPSED, UNLIMITED_TREE_ROWS, key => key === 3));
        expect(shownRows(rows)).toEqual(["0:1", "1:2", "2:3"]);
        expect(rows.rows.map(row => row.expanded)).toEqual([true, true, false]);
        expect(rows.rows.map(row => row.parentRow)).toEqual([NO_PARENT_ROW, 0, 1]);
        expect(shownRows(flattenTree(roots, KEY_SHAPE, flattening(NOTHING_COLLAPSED, UNLIMITED_TREE_ROWS, () => false)))).toEqual([]);
    });

    test("collapsing a search result hides the matches under it and reports it collapsed, and expanding it shows them again", () => {
        const matchesLensAndLight = (key: number): boolean => key === 3 || key === 4;
        const collapsedCamera = flattenTree(roots, KEY_SHAPE, flattening(new Set([2]), UNLIMITED_TREE_ROWS, matchesLensAndLight));
        expect(shownRows(collapsedCamera)).toEqual(["0:1", "1:2", "1:4"]);
        expect(collapsedCamera.rows.map(row => row.expanded)).toEqual([true, false, false]);
        const collapsedWorld = flattenTree(roots, KEY_SHAPE, flattening(new Set([1]), UNLIMITED_TREE_ROWS, matchesLensAndLight));
        expect(shownRows(collapsedWorld)).toEqual(["0:1"]);
        expect(collapsedWorld.rows[0].expanded).toBe(false);
        const expandedAgain = flattenTree(roots, KEY_SHAPE, flattening(NOTHING_COLLAPSED, UNLIMITED_TREE_ROWS, matchesLensAndLight));
        expect(shownRows(expandedAgain)).toEqual(["0:1", "1:2", "2:3", "1:4"]);
    });

    test("rows past the limit are counted, not shown", () => {
        const many = tree(Array.from({length: 10}, (_, index) => item(index + 1, `e${index + 1}`, null, index)));
        const rows = flattenTree(many, KEY_SHAPE, flattening(NOTHING_COLLAPSED, 4));
        expect(shownRows(rows)).toEqual(["0:1", "0:2", "0:3", "0:4"]);
        expect(rows.hiddenCount).toBe(6);
    });

    test("a deep chain is listed without recursion", () => {
        const depth = 20_000;
        const chain = tree(Array.from({length: depth}, (_, index) => item(index + 1, "", index === 0 ? null : index)));
        const rows = flattenTree(chain, KEY_SHAPE, flattening());
        expect(rows.rows.length).toBe(depth);
        expect([rows.rows[depth - 1].depth, rows.rows[depth - 1].parentRow]).toEqual([depth - 1, depth - 2]);
    });

    test("a shape over plain keys flattens a tree held as child lists", () => {
        const children = new Map<string, readonly string[]>([["a", ["b", "c"]], ["c", ["d"]]]);
        const shape = {childrenOf: (key: string) => children.get(key) ?? [], keyOf: (key: string) => key};
        const rows = flattenTree(["a", "e"], shape, {isCollapsed: key => key === "c", rowLimit: UNLIMITED_TREE_ROWS});
        expect(rows.rows.map(row => `${row.depth}:${row.key}`)).toEqual(["0:a", "1:b", "1:c", "0:e"]);
        expect(preorderKeys(["a", "e"], shape)).toEqual(["a", "b", "c", "d", "e"]);
    });
});
