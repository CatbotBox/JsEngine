import {dockStacks, findFloatingWindow, floatPanel, isDockBounds} from "../../engine/ui/dock/dockLayout";
import type {DockBounds, DockFloatingWindow, DockLayout, DockPanelCheck} from "../../engine/ui/dock/dockLayout";
import type {DockSlot} from "./dockSlots";

export interface FloatingPanelRecord<Panel extends string> {
    readonly panel: Panel;
    readonly bounds: DockBounds;
    readonly slot?: DockSlot;
}

export const FLOATING_PANELS_STORAGE_KEY = "jsengine.editor.floatingPanels";

const FLOATING_PANELS_VERSION = 1;
const NO_RECORDS: readonly FloatingPanelRecord<never>[] = [];
const SLOT_KINDS: ReadonlySet<unknown> = new Set(["tab", "split", "root"]);
const AXES: ReadonlySet<unknown> = new Set(["row", "column"]);
const NO_SHARE = 0;
const WHOLE_SHARE = 1;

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
    const partOfWhole = typeof share === "number" && share > NO_SHARE && share < WHOLE_SHARE;
    return typeof split === "string" && AXES.has(axis) && isIndex(index) && partOfWhole && Array.isArray(siblings) && siblings.length > 0 && siblings.every(id => typeof id === "string");
}

export function floatingWindowPanel<Panel extends string>(window: DockFloatingWindow<Panel>): Panel | undefined {
    return dockStacks(window.root)[0]?.active;
}

export function floatingDockPanels<Panel extends string>(layout: DockLayout<Panel>): Set<Panel> {
    return new Set(layout.floating.flatMap(window => dockStacks(window.root).flatMap(stack => stack.panels)));
}

export function floatingWindowOfPanel<Panel extends string>(layout: DockLayout<Panel>, panel: Panel): DockFloatingWindow<Panel> | undefined {
    return layout.floating.find(window => floatingWindowPanel(window) === panel);
}

export function raisedFloatingWindow<Panel extends string>(layout: DockLayout<Panel>, id: string): DockLayout<Panel> {
    const window = findFloatingWindow(layout, id);
    if (window === undefined || layout.floating[layout.floating.length - 1] === window) return layout;
    return {...layout, floating: [...layout.floating.filter(other => other !== window), window]};
}

export function floatingPanelRecords<Panel extends string>(layout: DockLayout<Panel>, slots: ReadonlyMap<Panel, DockSlot>): FloatingPanelRecord<Panel>[] {
    return layout.floating.flatMap(window => {
        const panel = floatingWindowPanel(window);
        if (panel === undefined) return [];
        const slot = slots.get(panel);
        return [slot === undefined ? {panel, bounds: window.bounds} : {panel, bounds: window.bounds, slot}];
    });
}

export function floatingPanelsText<Panel extends string>(records: readonly FloatingPanelRecord<Panel>[]): string {
    return JSON.stringify({version: FLOATING_PANELS_VERSION, panels: records});
}

function recordOf<Panel extends string>(value: unknown, isPanel: DockPanelCheck<Panel>): FloatingPanelRecord<Panel>[] {
    if (!isRecord(value) || !isPanel(value.panel) || !isDockBounds(value.bounds)) return [];
    const {x, y, width, height} = value.bounds, bounds = {x, y, width, height};
    return [isDockSlot(value.slot) ? {panel: value.panel, bounds, slot: value.slot} : {panel: value.panel, bounds}];
}

export function parseFloatingPanels<Panel extends string>(text: string | null, isPanel: DockPanelCheck<Panel>): readonly FloatingPanelRecord<Panel>[] {
    if (text === null) return NO_RECORDS;
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        return NO_RECORDS;
    }
    if (!isRecord(parsed) || parsed.version !== FLOATING_PANELS_VERSION || !Array.isArray(parsed.panels)) return NO_RECORDS;
    return firstRecordOfEachPanel(parsed.panels.flatMap(value => recordOf(value, isPanel)));
}

function firstRecordOfEachPanel<Panel extends string>(records: readonly FloatingPanelRecord<Panel>[]): FloatingPanelRecord<Panel>[] {
    const seen = new Set<Panel>();
    return records.filter(record => {
        if (seen.has(record.panel)) return false;
        seen.add(record.panel);
        return true;
    });
}

export function withFloatingPanels<Panel extends string>(layout: DockLayout<Panel>, records: readonly FloatingPanelRecord<Panel>[]): DockLayout<Panel> {
    return records.reduce((floated, record) => floatPanel(floated, record.panel, record.bounds), layout);
}
