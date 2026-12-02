import {describe, expect, test} from "../../testing/harness";
import {
    activatePanel,
    closeFloatingWindow,
    closePanel,
    DOCK_LAYOUT_VERSION,
    dockLayoutOf,
    dockLayoutText,
    dockPanelHome,
    dockSplit,
    dockStack,
    dockStacks,
    dockWindowIds,
    dockWindowOfPanel,
    dockWindowPanels,
    findDockSplit,
    findFloatingWindow,
    floatPanel,
    hasOwnFloatingWindow,
    isDockBounds,
    isDockPanelOpen,
    isFloatingPanel,
    MAIN_DOCK_WINDOW,
    moveFloatingWindow,
    movePanel,
    normalizeDockLayout,
    openDockPanels,
    openPanel,
    parseDockLayout,
    resizeSplit,
    ROOT_EDGE_SHARE,
    stackOfPanel,
} from "./dockLayout";
import type {DockBounds, DockLayout, DockNode, DockRules, DockSplit} from "./dockLayout";

const SAMPLE_SHAPE = "row(column(row([*hierarchy] [*scene] [*game]) [*project,console,history]) [*inspector])";
const PANELS: readonly string[] = ["hierarchy", "inspector", "scene", "game", "project", "console", "history", "settings", "assets"];
const KNOWN_PANELS: ReadonlySet<unknown> = new Set<unknown>(PANELS);
const EXTRA_INSTANCE = /:\d+$/;
const FIRST_INSTANCES_ONLY: DockRules = {remembersClosed: panel => !EXTRA_INSTANCE.test(panel)};

function isKnownPanel(value: unknown): value is string {
    return KNOWN_PANELS.has(value);
}

function closedOf(layout: DockLayout): string[] {
    const open = new Set(openDockPanels(layout));
    return PANELS.filter(panel => !open.has(panel));
}

function sample(): DockLayout {
    return dockLayoutOf<string>(dockSplit("split-1", "row", [
        dockSplit("split-2", "column", [
            dockSplit("split-3", "row", [dockStack("stack-4", ["hierarchy"]), dockStack("stack-5", ["scene"]), dockStack("stack-6", ["game"])], [0.2, 0.4, 0.4]),
            dockStack("stack-7", ["project", "console", "history"]),
        ], [0.75, 0.25]),
        dockStack("stack-8", ["inspector"]),
    ], [0.8, 0.2]));
}

function shape(node: DockNode | undefined): string {
    if (node === undefined) return "-";
    if (node.kind === "stack") return `[${node.panels.map(panel => panel === node.active ? `*${panel}` : panel).join(",")}]`;
    return `${node.axis}(${node.children.map(shape).join(" ")})`;
}

function rounded(sizes: readonly number[]): number[] {
    return sizes.map(size => Math.round(size * 1000) / 1000);
}

function splitSizes(layout: DockLayout, id: string): number[] {
    const split = findDockSplit(layout, id);
    if (split === undefined) throw new Error(`no split ${id}`);
    return rounded(split.sizes);
}

function rootSplit(layout: DockLayout): DockSplit {
    if (layout.root?.kind !== "split") throw new Error("the root is not a split");
    return layout.root;
}

function ids(layout: DockLayout): string[] {
    const all: string[] = [];
    const visit = (node: DockNode): void => {
        all.push(node.id);
        if (node.kind === "split") node.children.forEach(visit);
    };
    if (layout.root !== undefined) visit(layout.root);
    return all;
}

describe("dock layout queries", () => {
    test("panels are found by stack and listed in tree order", () => {
        const layout = sample();
        expect(shape(layout.root)).toBe(SAMPLE_SHAPE);
        expect(stackOfPanel(layout, "console")?.id).toBe("stack-7");
        expect(stackOfPanel(layout, "settings")).toBeUndefined();
        expect(openDockPanels(layout)).toEqual(["hierarchy", "scene", "game", "project", "console", "history", "inspector"]);
        expect([isDockPanelOpen(layout, "game"), isDockPanelOpen(layout, "assets")]).toEqual([true, false]);
        expect(dockStacks(layout.root).map(stack => stack.id)).toEqual(["stack-4", "stack-5", "stack-6", "stack-7", "stack-8"]);
    });

    test("bounds need four finite numbers and a positive size", () => {
        expect(isDockBounds({x: -5, y: 0, width: 1, height: 1})).toBe(true);
        expect(isDockBounds({x: 0, y: 0, width: -1, height: 1})).toBe(false);
        expect(isDockBounds({x: Number.NaN, y: 0, width: 1, height: 1})).toBe(false);
        expect(isDockBounds({x: 0, y: 0, width: 1})).toBe(false);
        expect(isDockBounds(null)).toBe(false);
    });
});

describe("activating and closing panels", () => {
    test("activating switches the stack's tab; activating the active or a closed panel changes nothing", () => {
        const layout = sample();
        expect(stackOfPanel(activatePanel(layout, "history"), "history")?.active).toBe("history");
        expect(activatePanel(layout, "project")).toBe(layout);
        expect(activatePanel(layout, "assets")).toBe(layout);
    });

    test("closing a background tab keeps the active one and remembers where the panel was", () => {
        const closed = closePanel(sample(), "history");
        expect(shape(closed.root)).toBe("row(column(row([*hierarchy] [*scene] [*game]) [*project,console]) [*inspector])");
        expect(closed.closed).toEqual([{panel: "history", stack: "stack-7", index: 2}]);
        expect(closedOf(closed)).toEqual(["history", "settings", "assets"]);
    });

    test("closing the active tab activates the tab after it, or the one before when it was last", () => {
        expect(stackOfPanel(closePanel(sample(), "project"), "console")?.active).toBe("console");
        const lastActive = activatePanel(sample(), "history");
        expect(stackOfPanel(closePanel(lastActive, "history"), "console")?.active).toBe("console");
    });

    test("closing a stack's only panel removes the stack and collapses its split", () => {
        const closed = closePanel(sample(), "inspector");
        expect(shape(closed.root)).toBe("column(row([*hierarchy] [*scene] [*game]) [*project,console,history])");
        expect(closed.closed).toEqual([{panel: "inspector", stack: "stack-8", index: 0}]);
        const noHierarchy = closePanel(sample(), "hierarchy");
        expect(splitSizes(noHierarchy, "split-3")).toEqual([0.5, 0.5]);
    });

    test("closing a closed panel changes nothing; closing everything leaves no root", () => {
        const layout = sample();
        expect(closePanel(layout, "assets")).toBe(layout);
        const empty = openDockPanels(layout).reduce((current, panel) => closePanel(current, panel), layout);
        expect(empty.root).toBeUndefined();
        expect(closedOf(empty).length).toBe(9);
    });

    test("reclosing a panel replaces its remembered place", () => {
        const layout = closePanel(movePanel(closePanel(sample(), "console"), "console", {stack: "stack-8", index: 0}), "console");
        expect(layout.closed).toEqual([{panel: "console", stack: "stack-8", index: 0}]);
    });

    test("a rule that does not remember a panel closes it without keeping its place", () => {
        const added = movePanel(sample(), "scene:2", {stack: "stack-5", edge: "right"});
        expect(shape(added.root)).toBe("row(column(row([*hierarchy] [*scene] [*scene:2] [*game]) [*project,console,history]) [*inspector])");
        const closedExtra = closePanel(added, "scene:2", FIRST_INSTANCES_ONLY);
        expect([isDockPanelOpen(closedExtra, "scene:2"), closedExtra.closed]).toEqual([false, []]);
        expect(closePanel(added, "scene:2").closed).toEqual([{panel: "scene:2", stack: "stack-9", index: 0}]);
        expect(closePanel(added, "scene", FIRST_INSTANCES_ONLY).closed).toEqual([{panel: "scene", stack: "stack-5", index: 0}]);
    });
});

describe("moving panels into a tab strip", () => {
    test("a panel joins another stack at the drop index and becomes its active tab", () => {
        const moved = movePanel(sample(), "console", {stack: "stack-4", index: 1});
        expect(shape(moved.root)).toBe("row(column(row([hierarchy,*console] [*scene] [*game]) [*project,history]) [*inspector])");
        expect(shape(movePanel(sample(), "console", {stack: "stack-4", index: 0}).root)).toBe("row(column(row([*console,hierarchy] [*scene] [*game]) [*project,history]) [*inspector])");
    });

    test("an index past the end appends; a negative index prepends", () => {
        expect(stackOfPanel(movePanel(sample(), "game", {stack: "stack-7", index: 99}), "game")?.panels).toEqual(["project", "console", "history", "game"]);
        expect(stackOfPanel(movePanel(sample(), "game", {stack: "stack-7", index: -3}), "game")?.panels).toEqual(["game", "project", "console", "history"]);
    });

    test("reordering within a stack counts the index before the dragged tab is lifted out", () => {
        expect(stackOfPanel(movePanel(sample(), "project", {stack: "stack-7", index: 3}), "project")?.panels).toEqual(["console", "history", "project"]);
        expect(stackOfPanel(movePanel(sample(), "history", {stack: "stack-7", index: 0}), "history")?.panels).toEqual(["history", "project", "console"]);
        const inPlace = movePanel(sample(), "console", {stack: "stack-7", index: 2});
        expect(stackOfPanel(inPlace, "console")?.panels).toEqual(["project", "console", "history"]);
        expect(stackOfPanel(inPlace, "console")?.active).toBe("console");
    });

    test("moving a stack's only panel away removes that stack", () => {
        const moved = movePanel(sample(), "hierarchy", {stack: "stack-5", index: 1});
        expect(shape(moved.root)).toBe("row(column(row([scene,*hierarchy] [*game]) [*project,console,history]) [*inspector])");
        expect(splitSizes(moved, "split-3")).toEqual([0.5, 0.5]);
    });

    test("an unknown target stack changes nothing", () => {
        const layout = sample();
        expect(movePanel(layout, "console", {stack: "stack-99", index: 0})).toBe(layout);
        expect(movePanel(layout, "console", {stack: "stack-99", edge: "left"})).toBe(layout);
    });
});

describe("moving panels to a stack's edge", () => {
    test("an edge along the parent split's axis inserts a sibling that takes half the target's share", () => {
        const moved = movePanel(sample(), "console", {stack: "stack-5", edge: "right"});
        expect(shape(moved.root)).toBe("row(column(row([*hierarchy] [*scene] [*console] [*game]) [*project,history]) [*inspector])");
        expect(splitSizes(moved, "split-3")).toEqual([0.2, 0.2, 0.2, 0.4]);
        const before = movePanel(sample(), "console", {stack: "stack-5", edge: "left", share: 0.25});
        expect(shape(before.root)).toBe("row(column(row([*hierarchy] [*console] [*scene] [*game]) [*project,history]) [*inspector])");
        expect(splitSizes(before, "split-3")).toEqual([0.2, 0.1, 0.3, 0.4]);
    });

    test("an edge across the parent split's axis wraps the target in a new split", () => {
        const moved = movePanel(sample(), "console", {stack: "stack-5", edge: "bottom"});
        expect(shape(moved.root)).toBe("row(column(row([*hierarchy] column([*scene] [*console]) [*game]) [*project,history]) [*inspector])");
        const wrapper = (findDockSplit(moved, "split-3")?.children[1]) as DockSplit;
        expect([wrapper.axis, rounded(wrapper.sizes)]).toEqual(["column", [0.5, 0.5]]);
        const above = movePanel(sample(), "game", {stack: "stack-8", edge: "top"});
        expect(shape(above.root)).toBe("row(column(row([*hierarchy] [*scene]) [*project,console,history]) column([*game] [*inspector]))");
    });

    test("new stacks and splits get ids no other node or remembered place uses", () => {
        const remembering = closePanel(sample(), "hierarchy");
        const moved = movePanel(remembering, "console", {stack: "stack-5", edge: "bottom"});
        const all = ids(moved);
        expect(new Set(all).size).toBe(all.length);
        expect(all.includes("stack-4")).toBe(false);
        expect(stackOfPanel(moved, "console")?.id).toBe("stack-9");
    });

    test("a tab dropped on its own stack's edge splits off when the stack has other tabs", () => {
        const moved = movePanel(sample(), "console", {stack: "stack-7", edge: "right"});
        expect(shape(moved.root)).toBe("row(column(row([*hierarchy] [*scene] [*game]) row([*project,history] [*console])) [*inspector])");
    });

    test("a stack's only panel dropped on its own stack changes nothing", () => {
        const layout = sample();
        expect(movePanel(layout, "inspector", {stack: "stack-8", edge: "left"})).toBe(layout);
        expect(movePanel(layout, "inspector", {stack: "stack-8", index: 0})).toBe(layout);
    });

    test("an edge drop keeps nested splits of one axis merged", () => {
        const moved = movePanel(sample(), "history", {stack: "stack-8", edge: "left"});
        expect(shape(moved.root)).toBe("row(column(row([*hierarchy] [*scene] [*game]) [*project,console]) [*history] [*inspector])");
        expect(splitSizes(moved, "split-1")).toEqual([0.8, 0.1, 0.1]);
    });
});

describe("moving panels to the dock root's edge", () => {
    test("a root edge along the root split's axis adds an outer child with the root edge share", () => {
        const moved = movePanel(sample(), "console", {rootEdge: "left"});
        expect(shape(moved.root)).toBe("row([*console] column(row([*hierarchy] [*scene] [*game]) [*project,history]) [*inspector])");
        expect(splitSizes(moved, "split-1")).toEqual([ROOT_EDGE_SHARE, 0.6, 0.15]);
    });

    test("a root edge across the root's axis wraps the whole root", () => {
        const moved = movePanel(sample(), "console", {rootEdge: "bottom", share: 0.3});
        expect(shape(moved.root)).toBe("column(row(column(row([*hierarchy] [*scene] [*game]) [*project,history]) [*inspector]) [*console])");
        expect(rounded(rootSplit(moved).sizes)).toEqual([0.7, 0.3]);
    });

    test("the only panel of a lone root stack stays put, and an empty dock gets a root stack", () => {
        const lone = dockLayoutOf(dockStack("stack-1", ["game"]));
        expect(movePanel(lone, "game", {rootEdge: "right"})).toBe(lone);
        const empty = dockLayoutOf<string>(undefined);
        expect(shape(movePanel(empty, "game", {rootEdge: "right"}).root)).toBe("[*game]");
    });

    test("shares outside the allowed range are clamped", () => {
        expect(splitSizes(movePanel(sample(), "console", {rootEdge: "left", share: 7}), "split-1")[0]).toBe(0.95);
        expect(splitSizes(movePanel(sample(), "console", {rootEdge: "left", share: Number.NaN}), "split-1")[0]).toBe(0.5);
    });
});

describe("opening panels", () => {
    test("an open panel is only activated", () => {
        expect(stackOfPanel(openPanel(sample(), "history"), "history")?.active).toBe("history");
    });

    test("a closed panel goes back to its remembered stack and index when that stack still exists", () => {
        const reopened = openPanel(closePanel(sample(), "console"), "console");
        expect(stackOfPanel(reopened, "console")?.panels).toEqual(["project", "console", "history"]);
        expect(stackOfPanel(reopened, "console")?.active).toBe("console");
        expect(reopened.closed).toEqual([]);
        const shrunk = closePanel(closePanel(sample(), "history"), "console");
        expect(stackOfPanel(openPanel(shrunk, "history"), "history")?.panels).toEqual(["project", "history"]);
    });

    test("without its old stack a panel takes the first home whose anchor is open", () => {
        const closed = closePanel(closePanel(sample(), "inspector"), "scene");
        const reopened = openPanel(closed, "inspector", [{nextTo: "scene", edge: "left"}, {rootEdge: "right", share: 0.2}]);
        expect(shape(reopened.root)).toBe("row(column(row([*hierarchy] [*game]) [*project,console,history]) [*inspector])");
        expect(rounded(rootSplit(reopened).sizes)).toEqual([0.8, 0.2]);
        const tabbed = openPanel(sample(), "settings", [{withPanel: "assets"}, {withPanel: "console"}]);
        expect(stackOfPanel(tabbed, "settings")?.panels).toEqual(["project", "console", "history", "settings"]);
        const beside = openPanel(sample(), "assets", [{nextTo: "game", edge: "bottom", share: 0.3}]);
        expect(shape(beside.root)).toBe("row(column(row([*hierarchy] [*scene] column([*game] [*assets])) [*project,console,history]) [*inspector])");
    });

    test("with no usable home a panel joins the first stack, and an empty dock gets a root stack", () => {
        expect(stackOfPanel(openPanel(sample(), "assets", [{withPanel: "settings"}]), "assets")?.id).toBe("stack-4");
        expect(shape(openPanel(dockLayoutOf<string>(undefined), "assets").root)).toBe("[*assets]");
    });
});

describe("resizing splits", () => {
    test("sizes are stored as proportions", () => {
        expect(splitSizes(resizeSplit(sample(), "split-1", [3, 1]), "split-1")).toEqual([0.75, 0.25]);
    });

    test("a wrong count, a non-positive size or an unknown split changes nothing", () => {
        const layout = sample();
        expect(resizeSplit(layout, "split-1", [1, 1, 1])).toBe(layout);
        expect(resizeSplit(layout, "split-1", [1, 0])).toBe(layout);
        expect(resizeSplit(layout, "split-1", [1, Number.POSITIVE_INFINITY])).toBe(layout);
        expect(resizeSplit(layout, "split-9", [1, 1])).toBe(layout);
        expect(resizeSplit(layout, "stack-8", [1])).toBe(layout);
    });
});

describe("normalizing", () => {
    test("empty stacks go, single-child splits collapse and same-axis nested splits merge their shares", () => {
        const messy = normalizeDockLayout<string>({
            version: DOCK_LAYOUT_VERSION,
            root: dockSplit("split-1", "row", [
                dockSplit("split-2", "row", [dockStack("stack-3", ["hierarchy"]), dockStack("stack-4", ["scene"])], [1, 3]),
                dockSplit("split-5", "column", [dockStack("stack-6", []), dockStack("stack-7", ["game"])], [1, 1]),
                dockStack("stack-8", []),
            ], [0.5, 0.5, 0.2]),
            closed: [],
            floating: [],
        });
        expect(shape(messy.root)).toBe("row([*hierarchy] [*scene] [*game])");
        expect(rounded(rootSplit(messy).sizes)).toEqual([0.125, 0.375, 0.5]);
    });

    test("a missing active tab becomes the first, panels open twice keep their first place, and bad sizes are evened out", () => {
        const fixed = normalizeDockLayout<string>({
            version: DOCK_LAYOUT_VERSION,
            root: dockSplit("split-1", "row", [dockStack("stack-2", ["scene", "game"], "console"), dockStack("stack-3", ["game", "console"])], [Number.NaN, 1]),
            closed: [{panel: "console", stack: "stack-3", index: 1}, {panel: "assets", stack: "stack-2", index: 0}],
            floating: [],
        });
        expect(shape(fixed.root)).toBe("row([*scene,game] [*console])");
        expect(rounded(rootSplit(fixed).sizes)).toEqual([0.5, 0.5]);
        expect(fixed.closed).toEqual([{panel: "assets", stack: "stack-2", index: 0}]);
    });

    test("remembered places of panels the rules do not remember are dropped", () => {
        const layout: DockLayout = {version: DOCK_LAYOUT_VERSION, root: dockStack("stack-1", ["game"]), closed: [{panel: "scene:2", stack: "stack-1", index: 0}, {panel: "scene", stack: "stack-1", index: 0}], floating: []};
        expect(normalizeDockLayout(layout, FIRST_INSTANCES_ONLY).closed).toEqual([{panel: "scene", stack: "stack-1", index: 0}]);
        expect(normalizeDockLayout(layout).closed.length).toBe(2);
    });
});

describe("stored layouts", () => {
    test("a layout survives a round trip through its text", () => {
        const layout = closePanel(sample(), "console");
        expect(parseDockLayout(dockLayoutText(layout), isKnownPanel)).toEqual(layout);
        const empty = dockLayoutOf(undefined, [{panel: "game", stack: "stack-1", index: 0}]);
        expect(parseDockLayout(dockLayoutText(empty), isKnownPanel)).toEqual(empty);
    });

    test("nothing stored, broken JSON, another version or a non-object is no layout", () => {
        expect(parseDockLayout(null, isKnownPanel)).toBeUndefined();
        expect(parseDockLayout("{not json", isKnownPanel)).toBeUndefined();
        expect(parseDockLayout("[1, 2]", isKnownPanel)).toBeUndefined();
        expect(parseDockLayout("\"layout\"", isKnownPanel)).toBeUndefined();
        expect(parseDockLayout(JSON.stringify({...sample(), version: DOCK_LAYOUT_VERSION + 1}), isKnownPanel)).toBeUndefined();
        expect(parseDockLayout(JSON.stringify({root: sample().root, closed: []}), isKnownPanel)).toBeUndefined();
    });

    test("a malformed node makes the whole layout invalid", () => {
        const stored = (root: unknown): string => JSON.stringify({version: DOCK_LAYOUT_VERSION, root, closed: []});
        const stack = {kind: "stack", id: "stack-1", panels: ["scene"], active: "scene"};
        expect(parseDockLayout(stored({...stack, kind: "pane"}), isKnownPanel)).toBeUndefined();
        expect(parseDockLayout(stored({...stack, id: ""}), isKnownPanel)).toBeUndefined();
        expect(parseDockLayout(stored({...stack, id: 3}), isKnownPanel)).toBeUndefined();
        expect(parseDockLayout(stored({...stack, panels: "scene"}), isKnownPanel)).toBeUndefined();
        const split = (fields: Record<string, unknown>): unknown => ({kind: "split", id: "split-0", axis: "row", children: [stack, {...stack, id: "stack-2", panels: ["game"]}], sizes: [1, 1], ...fields});
        expect(parseDockLayout(stored(split({})), isKnownPanel)).toBeDefined();
        expect(parseDockLayout(stored(split({axis: "diagonal"})), isKnownPanel)).toBeUndefined();
        expect(parseDockLayout(stored(split({sizes: [1]})), isKnownPanel)).toBeUndefined();
        expect(parseDockLayout(stored(split({sizes: [1, -1]})), isKnownPanel)).toBeUndefined();
        expect(parseDockLayout(stored(split({sizes: [1, "1"]})), isKnownPanel)).toBeUndefined();
        expect(parseDockLayout(stored(split({children: []})), isKnownPanel)).toBeUndefined();
        expect(parseDockLayout(stored(split({children: [stack, stack]})), isKnownPanel)).toBeUndefined();
        expect(parseDockLayout(stored(split({children: [stack, 5]})), isKnownPanel)).toBeUndefined();
    });

    test("panels the check rejects are dropped, a stack left empty disappears, and missing panels count as closed", () => {
        const text = JSON.stringify({
            version: DOCK_LAYOUT_VERSION,
            root: {kind: "split", id: "split-1", axis: "row", sizes: [1, 2, 1], children: [
                {kind: "stack", id: "stack-2", panels: ["timeline", "scene", 7], active: "timeline"},
                {kind: "stack", id: "stack-3", panels: ["profiler"], active: "profiler"},
                {kind: "stack", id: "stack-4", panels: ["game", "scene"], active: "scene"},
            ]},
            closed: [],
        });
        const parsed = parseDockLayout(text, isKnownPanel);
        expect(shape(parsed?.root)).toBe("row([*scene] [*game])");
        expect(rounded(parsed === undefined ? [] : rootSplit(parsed).sizes)).toEqual([0.5, 0.5]);
        expect(parsed === undefined ? [] : closedOf(parsed)).toEqual(["hierarchy", "inspector", "project", "console", "history", "settings", "assets"]);
    });

    test("no root means every panel is closed", () => {
        expect(parseDockLayout(JSON.stringify({version: DOCK_LAYOUT_VERSION, closed: []}), isKnownPanel)?.root).toBeUndefined();
        expect(parseDockLayout(JSON.stringify({version: DOCK_LAYOUT_VERSION, root: null}), isKnownPanel)?.closed).toEqual([]);
        expect(parseDockLayout(JSON.stringify({version: DOCK_LAYOUT_VERSION, root: {kind: "stack", id: "stack-1", panels: ["timeline"], active: "timeline"}}), isKnownPanel)?.root).toBeUndefined();
    });

    test("remembered places that are malformed, rejected or for open panels are dropped", () => {
        const text = JSON.stringify({
            version: DOCK_LAYOUT_VERSION,
            root: {kind: "stack", id: "stack-1", panels: ["scene"], active: "scene"},
            closed: [
                {panel: "console", stack: "stack-1", index: 0},
                {panel: "scene", stack: "stack-1", index: 0},
                {panel: "timeline", stack: "stack-1", index: 0},
                {panel: "history", stack: 4, index: 0},
                {panel: "assets", stack: "stack-1", index: -1},
                {panel: "settings", stack: "stack-1", index: 1.5},
                "inspector",
            ],
        });
        expect(parseDockLayout(text, isKnownPanel)?.closed).toEqual([{panel: "console", stack: "stack-1", index: 0}]);
    });

    test("parsing applies the rules to remembered places", () => {
        const text = JSON.stringify({version: DOCK_LAYOUT_VERSION, root: null, closed: [{panel: "scene:2", stack: "stack-1", index: 0}, {panel: "game", stack: "stack-1", index: 0}]});
        const anyPanel = (value: unknown): value is string => typeof value === "string";
        expect(parseDockLayout(text, anyPanel, FIRST_INSTANCES_ONLY)?.closed).toEqual([{panel: "game", stack: "stack-1", index: 0}]);
        expect(parseDockLayout(text, anyPanel)?.closed.length).toBe(2);
    });
});

const FLOAT_BOUNDS: DockBounds = {x: 100, y: 120, width: 480, height: 320};
const MOVED_BOUNDS: DockBounds = {x: 1700, y: 40, width: 400, height: 600};

function floatingShape(layout: DockLayout, id: string): string {
    return shape(findFloatingWindow(layout, id)?.root);
}

describe("floating windows", () => {
    test("floating a panel moves it into a new window at the given bounds, with fresh ids", () => {
        const floated = floatPanel(sample(), "console", FLOAT_BOUNDS);
        expect(shape(floated.root)).toBe("row(column(row([*hierarchy] [*scene] [*game]) [*project,history]) [*inspector])");
        expect(floated.floating.map(window => [window.id, window.bounds])).toEqual([["float-9", FLOAT_BOUNDS]]);
        expect(floatingShape(floated, "float-9")).toBe("[*console]");
        expect(stackOfPanel(floated, "console")?.id).toBe("stack-10");
        expect(dockWindowIds(floated)).toEqual([MAIN_DOCK_WINDOW, "float-9"]);
        expect([dockWindowOfPanel(floated, "console"), dockWindowOfPanel(floated, "project"), dockWindowOfPanel(floated, "assets")]).toEqual(["float-9", MAIN_DOCK_WINDOW, undefined]);
        expect([isFloatingPanel(floated, "console"), isFloatingPanel(floated, "project"), hasOwnFloatingWindow(floated, "console")]).toEqual([true, false, true]);
        expect(openDockPanels(floated)).toEqual(["hierarchy", "scene", "game", "project", "history", "inspector", "console"]);
        expect(closedOf(floated)).toEqual(["settings", "assets"]);
    });

    test("floating the only panel of a floating window moves that window instead of opening another", () => {
        const floated = floatPanel(sample(), "console", FLOAT_BOUNDS);
        const moved = floatPanel(floated, "console", MOVED_BOUNDS);
        expect(moved.floating.map(window => [window.id, window.bounds])).toEqual([["float-9", MOVED_BOUNDS]]);
        expect(floatPanel(floated, "console", FLOAT_BOUNDS)).toBe(floated);
    });

    test("a closed panel floats too and forgets its remembered place", () => {
        const floated = floatPanel(closePanel(sample(), "console"), "console", FLOAT_BOUNDS);
        expect(floated.closed).toEqual([]);
        expect(floatingShape(floated, "float-9")).toBe("[*console]");
        expect(closedOf(floatPanel(sample(), "settings", FLOAT_BOUNDS))).toEqual(["assets"]);
    });

    test("bounds that are not finite or have no size change nothing", () => {
        const layout = sample();
        expect(floatPanel(layout, "console", {...FLOAT_BOUNDS, width: Number.NaN})).toBe(layout);
        expect(floatPanel(layout, "console", {...FLOAT_BOUNDS, height: 0})).toBe(layout);
    });

    test("panels move into a floating window's tabs, stack edges and root edges", () => {
        const floated = floatPanel(sample(), "console", FLOAT_BOUNDS);
        const tabbed = movePanel(floated, "history", {stack: "stack-10", index: 0});
        expect(floatingShape(tabbed, "float-9")).toBe("[*history,console]");
        expect(stackOfPanel(tabbed, "project")?.panels).toEqual(["project"]);
        const edged = movePanel(tabbed, "project", {stack: "stack-10", edge: "right"});
        expect(shape(edged.root)).toBe("row([*hierarchy] [*scene] [*game] [*inspector])");
        expect(floatingShape(edged, "float-9")).toBe("row([*history,console] [*project])");
        const rooted = movePanel(edged, "inspector", {rootEdge: "bottom", window: "float-9"});
        expect(shape(rooted.root)).toBe("row([*hierarchy] [*scene] [*game])");
        expect(floatingShape(rooted, "float-9")).toBe("column(row([*history,console] [*project]) [*inspector])");
        expect(dockWindowPanels(rooted, "float-9")).toEqual(["history", "console", "project", "inspector"]);
        const floatingRoot = findFloatingWindow(rooted, "float-9")?.root;
        expect(floatingRoot?.kind === "split" ? rounded(floatingRoot.sizes) : []).toEqual([0.75, 0.25]);
    });

    test("moving a floating window's last panel into another window closes the floating one", () => {
        const floated = floatPanel(sample(), "console", FLOAT_BOUNDS);
        const tabbed = movePanel(floated, "console", {stack: "stack-7", index: 1});
        expect(tabbed.floating).toEqual([]);
        expect(stackOfPanel(tabbed, "console")?.panels).toEqual(["project", "console", "history"]);
        const edged = movePanel(floated, "console", {stack: "stack-8", edge: "left"});
        expect(edged.floating).toEqual([]);
        expect(shape(edged.root)).toBe("row(column(row([*hierarchy] [*scene] [*game]) [*project,history]) [*console] [*inspector])");
        const second = floatPanel(floated, "project", MOVED_BOUNDS);
        const projectWindow = dockWindowOfPanel(second, "project")!;
        const joined = movePanel(second, "console", {stack: stackOfPanel(second, "project")!.id, index: 0});
        expect(joined.floating.map(window => window.id)).toEqual([projectWindow]);
        expect(dockWindowPanels(joined, projectWindow)).toEqual(["console", "project"]);
    });

    test("an unknown window, or a floating window's only panel dropped on itself, changes nothing", () => {
        const floated = floatPanel(sample(), "console", FLOAT_BOUNDS);
        expect(movePanel(floated, "history", {rootEdge: "left", window: "float-99"})).toBe(floated);
        expect(movePanel(floated, "console", {rootEdge: "left", window: "float-9"})).toBe(floated);
        expect(movePanel(floated, "console", {stack: "stack-10", edge: "left"})).toBe(floated);
        expect(movePanel(floated, "console", {stack: "stack-10", index: 0})).toBe(floated);
    });

    test("closing a floating window closes its panels, which then reopen at their homes", () => {
        const floated = movePanel(floatPanel(sample(), "console", FLOAT_BOUNDS), "history", {stack: "stack-10", index: 1});
        const closed = closeFloatingWindow(floated, "float-9");
        expect(closed.floating).toEqual([]);
        expect(closed.closed).toEqual([{panel: "console", stack: "stack-10", index: 0}, {panel: "history", stack: "stack-10", index: 1}]);
        expect(closedOf(closed)).toEqual(["console", "history", "settings", "assets"]);
        expect(closeFloatingWindow(closed, "float-9")).toBe(closed);
        expect(stackOfPanel(openPanel(closed, "console", [{withPanel: "project"}]), "console")?.panels).toEqual(["project", "console"]);
    });

    test("closing a floating window remembers only the panels its rules remember", () => {
        const floated = floatPanel(movePanel(sample(), "scene:2", {stack: "stack-6", index: 1}), "scene:2", FLOAT_BOUNDS);
        const window = floated.floating[0];
        const withConsole = movePanel(floated, "console", {stack: dockStacks(window.root)[0].id, index: 1});
        const closed = closeFloatingWindow(withConsole, window.id, FIRST_INSTANCES_ONLY);
        expect(closed.closed.map(entry => entry.panel)).toEqual(["console"]);
        expect(isDockPanelOpen(closed, "scene:2")).toBe(false);
    });

    test("a tab closed inside a floating window reopens there while the window is open", () => {
        const floated = movePanel(floatPanel(sample(), "console", FLOAT_BOUNDS), "history", {stack: "stack-10", index: 1});
        const closedTab = closePanel(floated, "history");
        expect(floatingShape(closedTab, "float-9")).toBe("[*console]");
        const reopened = openPanel(closedTab, "history");
        expect(floatingShape(reopened, "float-9")).toBe("[console,*history]");
    });

    test("homes only count anchors in the main window", () => {
        const layout = closePanel(closePanel(floatPanel(sample(), "project", FLOAT_BOUNDS), "console"), "history");
        expect(shape(layout.root)).toBe("row([*hierarchy] [*scene] [*game] [*inspector])");
        const reopened = openPanel(layout, "console", [{withPanel: "project"}, {nextTo: "game", edge: "bottom"}]);
        expect(dockWindowOfPanel(reopened, "console")).toBe(MAIN_DOCK_WINDOW);
        expect(shape(reopened.root)).toBe("row([*hierarchy] [*scene] column([*game] [*console]) [*inspector])");
        expect(stackOfPanel(openPanel(layout, "console", [{withPanel: "project"}]), "console")?.id).toBe("stack-4");
    });

    test("docking a floating panel puts it at its first home and leaves the rest of its window", () => {
        const floated = movePanel(floatPanel(sample(), "console", FLOAT_BOUNDS), "history", {stack: "stack-10", index: 1});
        const docked = dockPanelHome(floated, "console", [{withPanel: "project"}]);
        expect(stackOfPanel(docked, "console")?.panels).toEqual(["project", "console"]);
        expect(stackOfPanel(docked, "console")?.active).toBe("console");
        expect(floatingShape(docked, "float-9")).toBe("[*history]");
        const all = dockPanelHome(docked, "history", [{withPanel: "project"}]);
        expect(all.floating).toEqual([]);
        expect(stackOfPanel(all, "history")?.panels).toEqual(["project", "console", "history"]);
        const layout = sample();
        expect(dockPanelHome(layout, "console", [{withPanel: "inspector"}])).toEqual(activatePanel(layout, "console"));
    });

    test("moving a floating window replaces its bounds; unknown windows and unusable or equal bounds change nothing", () => {
        const floated = floatPanel(sample(), "console", FLOAT_BOUNDS);
        expect(moveFloatingWindow(floated, "float-9", MOVED_BOUNDS).floating[0].bounds).toEqual(MOVED_BOUNDS);
        expect(moveFloatingWindow(floated, "float-9", {...FLOAT_BOUNDS})).toBe(floated);
        expect(moveFloatingWindow(floated, "float-1", MOVED_BOUNDS)).toBe(floated);
        expect(moveFloatingWindow(floated, "float-9", {...MOVED_BOUNDS, width: -1})).toBe(floated);
    });

    test("splits inside a floating window resize like the main window's", () => {
        const split = movePanel(floatPanel(sample(), "console", FLOAT_BOUNDS), "history", {stack: "stack-10", edge: "bottom"});
        expect(floatingShape(split, "float-9")).toBe("column([*console] [*history])");
        expect(splitSizes(resizeSplit(split, "split-12", [3, 1]), "split-12")).toEqual([0.75, 0.25]);
    });

    test("normalizing drops empty and repeated floating windows, and a panel open in the main window stays there", () => {
        const normalized = normalizeDockLayout<string>({
            version: DOCK_LAYOUT_VERSION,
            root: dockStack("stack-1", ["console"]),
            closed: [{panel: "history", stack: "stack-4", index: 0}],
            floating: [
                {id: "float-2", bounds: FLOAT_BOUNDS, root: dockStack("stack-3", ["console", "project"])},
                {id: "float-2", bounds: MOVED_BOUNDS, root: dockStack("stack-4", ["history"])},
                {id: "float-5", bounds: FLOAT_BOUNDS, root: dockStack("stack-6", ["console"])},
            ],
        });
        expect(normalized.floating).toEqual([{id: "float-2", bounds: FLOAT_BOUNDS, root: dockStack("stack-3", ["project"])}]);
        expect(normalized.closed).toEqual([{panel: "history", stack: "stack-4", index: 0}]);
    });
});

describe("stored layouts with floating windows", () => {
    test("floating windows survive a round trip through the layout's text", () => {
        const layout = movePanel(floatPanel(sample(), "console", FLOAT_BOUNDS), "history", {stack: "stack-10", edge: "right"});
        expect(parseDockLayout(dockLayoutText(layout), isKnownPanel)).toEqual(layout);
        expect(JSON.parse(dockLayoutText(layout)).version).toBe(DOCK_LAYOUT_VERSION);
    });

    test("version 1 and 2 layouts still read", () => {
        expect(parseDockLayout(JSON.stringify({version: 1, root: sample().root, closed: []}), isKnownPanel)).toEqual(sample());
        expect(parseDockLayout(JSON.stringify({version: 2, root: sample().root, closed: [], floating: []}), isKnownPanel)).toEqual(sample());
    });

    test("malformed floating windows are dropped and the rest of the layout stays", () => {
        const stack = (id: string, panels: readonly string[]): unknown => ({kind: "stack", id, panels, active: panels[0]});
        const text = JSON.stringify({
            version: DOCK_LAYOUT_VERSION,
            root: stack("stack-1", ["scene"]),
            closed: [],
            floating: [
                {id: "float-2", bounds: {...FLOAT_BOUNDS, width: 0}, root: stack("stack-3", ["console"])},
                {id: "stack-1", bounds: FLOAT_BOUNDS, root: stack("stack-4", ["console"])},
                {id: MAIN_DOCK_WINDOW, bounds: FLOAT_BOUNDS, root: stack("stack-5", ["console"])},
                {id: "float-6", bounds: FLOAT_BOUNDS, root: stack("stack-7", ["timeline"])},
                {id: "float-8", bounds: FLOAT_BOUNDS, root: {kind: "pane", id: "stack-9"}},
                {id: "float-10", bounds: {...MOVED_BOUNDS, extra: true}, root: stack("stack-11", ["console", "scene"])},
                "float-12",
            ],
        });
        const parsed = parseDockLayout(text, isKnownPanel);
        expect(shape(parsed?.root)).toBe("[*scene]");
        expect(parsed?.floating).toEqual([{id: "float-10", bounds: MOVED_BOUNDS, root: dockStack("stack-11", ["console"])}]);
    });
});
