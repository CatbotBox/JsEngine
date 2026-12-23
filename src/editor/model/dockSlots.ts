import {closePanel, dockNodes, dockPanelHome, dockSplit, dockStack, dockStacks, dockWindowOfNode, dockWindowOfPanel, findDockStack, MAIN_DOCK_WINDOW, movePanel, normalizeDockLayout, stackOfPanel} from "../../engine/ui/dock/dockLayout";
import type {DockAxis, DockHome, DockLayout, DockNode, DockPanelCheck, DockRules, DockSplit} from "../../engine/ui/dock/dockLayout";
import {unusedDockId} from "./dockNodeIds";

export interface DockTabSlot {
    readonly kind: "tab";
    readonly stack: string;
    readonly index: number;
}

export interface DockSplitSlot {
    readonly kind: "split";
    readonly stack: string;
    readonly split: string;
    readonly axis: DockAxis;
    readonly index: number;
    readonly share: number;
    readonly siblings: readonly string[];
}

export interface DockRootSlot {
    readonly kind: "root";
    readonly stack: string;
}

export type DockSlot = DockTabSlot | DockSplitSlot | DockRootSlot;

const FORGETS_EVERY_PANEL: DockRules = {remembersClosed: () => false};
const STACK_ID_PREFIX = "stack";
const SPLIT_ID_PREFIX = "split";
const SOLE_SIBLING = 1;
const FIRST_CHILD = 0;
const WHOLE = 1;
const NO_SHARE = 0;
const SLOT_KINDS: ReadonlySet<unknown> = new Set(["tab", "split", "root"]);
const AXES: ReadonlySet<unknown> = new Set(["row", "column"]);

function parentSplitOf<Panel extends string>(node: DockNode<Panel> | undefined, id: string): DockSplit<Panel> | undefined {
    if (node === undefined || node.kind === "stack") return undefined;
    if (node.children.some(child => child.id === id)) return node;
    for (const child of node.children) {
        const found = parentSplitOf(child, id);
        if (found !== undefined) return found;
    }
    return undefined;
}

export function dockSlotOf<Panel extends string>(layout: DockLayout<Panel>, panel: Panel): DockSlot | undefined {
    const stack = stackOfPanel(layout, panel);
    if (stack === undefined || dockWindowOfPanel(layout, panel) !== MAIN_DOCK_WINDOW) return undefined;
    if (stack.panels.length > SOLE_SIBLING) return {kind: "tab", stack: stack.id, index: stack.panels.indexOf(panel)};
    const split = parentSplitOf(layout.root, stack.id);
    if (split === undefined) return {kind: "root", stack: stack.id};
    const index = split.children.findIndex(child => child.id === stack.id);
    const siblings = split.children.filter(child => child.id !== stack.id).map(child => child.id);
    return {kind: "split", stack: stack.id, split: split.id, axis: split.axis, index, share: split.sizes[index], siblings};
}

function replacedNode<Panel extends string>(node: DockNode<Panel>, id: string, replacement: DockNode<Panel>): DockNode<Panel> {
    if (node.id === id) return replacement;
    if (node.kind === "stack") return node;
    return {...node, children: node.children.map(child => replacedNode(child, id, replacement))};
}

function withReplacedNode<Panel extends string>(layout: DockLayout<Panel>, id: string, replacement: DockNode<Panel>): DockLayout<Panel> {
    return normalizeDockLayout({...layout, root: layout.root === undefined ? undefined : replacedNode(layout.root, id, replacement)});
}

function besideSibling<Panel extends string>(layout: DockLayout<Panel>, slot: DockSplitSlot, created: DockNode<Panel>): DockLayout<Panel> | undefined {
    const sibling = dockNodes(layout.root).find(node => node.id === slot.siblings[FIRST_CHILD]);
    if (sibling === undefined) return undefined;
    const leading = slot.index === FIRST_CHILD;
    const children = leading ? [created, sibling] : [sibling, created];
    const sizes = leading ? [slot.share, WHOLE - slot.share] : [WHOLE - slot.share, slot.share];
    return withReplacedNode(layout, sibling.id, dockSplit(unusedDockId(layout, slot.split, SPLIT_ID_PREFIX), slot.axis, children, sizes));
}

function intoSplit<Panel extends string>(layout: DockLayout<Panel>, slot: DockSplitSlot, created: DockNode<Panel>): DockLayout<Panel> | undefined {
    const split = dockNodes(layout.root).find(node => node.id === slot.split);
    if (split?.kind !== "split" || split.children.map(child => child.id).join() !== slot.siblings.join()) return undefined;
    const children = [...split.children], sizes = split.sizes.map(size => size * (WHOLE - slot.share));
    children.splice(slot.index, 0, created);
    sizes.splice(slot.index, 0, slot.share);
    return withReplacedNode(layout, split.id, {...split, children, sizes});
}

function placedAtSlot<Panel extends string>(layout: DockLayout<Panel>, panel: Panel, slot: DockSlot): DockLayout<Panel> | undefined {
    if (slot.kind === "tab") {
        const stack = findDockStack(layout, slot.stack);
        if (stack === undefined || dockWindowOfNode(layout, stack.id) !== MAIN_DOCK_WINDOW) return undefined;
        return movePanel(layout, panel, {stack: stack.id, index: Math.min(slot.index, stack.panels.length)});
    }
    const removed = closePanel(layout, panel, FORGETS_EVERY_PANEL);
    const created = dockStack(unusedDockId(removed, slot.stack, STACK_ID_PREFIX), [panel]);
    if (slot.kind === "root") return removed.root === undefined ? normalizeDockLayout({...removed, root: created}) : undefined;
    return slot.siblings.length === SOLE_SIBLING ? besideSibling(removed, slot, created) : intoSplit(removed, slot, created);
}

export function dockedAtSlot<Panel extends string>(layout: DockLayout<Panel>, panel: Panel, slotOrNone: DockSlot | undefined, homes: readonly DockHome<Panel>[]): DockLayout<Panel> {
    const placed = slotOrNone === undefined || dockWindowOfPanel(layout, panel) === MAIN_DOCK_WINDOW ? undefined : placedAtSlot(layout, panel, slotOrNone);
    return placed !== undefined && dockStacks(placed.root).some(stack => stack.panels.includes(panel)) ? placed : dockPanelHome(layout, panel, homes);
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isIndex(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isDockSlot(value: unknown): value is DockSlot {
    if (!isRecord(value) || !SLOT_KINDS.has(value.kind) || typeof value.stack !== "string") return false;
    if (value.kind === "root") return true;
    if (value.kind === "tab") return isIndex(value.index);
    const {split, axis, index, share, siblings} = value;
    const partOfWhole = typeof share === "number" && share > NO_SHARE && share < WHOLE;
    return typeof split === "string" && AXES.has(axis) && isIndex(index) && partOfWhole && Array.isArray(siblings) && siblings.length > 0 && siblings.every(id => typeof id === "string");
}

export function dockSlotsText<Panel extends string>(slots: ReadonlyMap<Panel, DockSlot>): string {
    return JSON.stringify(Object.fromEntries(slots));
}

export function parseDockSlots<Panel extends string>(text: string | null, isPanel: DockPanelCheck<Panel>): Map<Panel, DockSlot> {
    const slots = new Map<Panel, DockSlot>();
    if (text === null) return slots;
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        return slots;
    }
    if (!isRecord(parsed)) return slots;
    for (const [panel, slot] of Object.entries(parsed)) {
        if (isPanel(panel) && isDockSlot(slot)) slots.set(panel, slot);
    }
    return slots;
}
