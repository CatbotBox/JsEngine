import type {DockSize} from "../../engine/ui/dock/dockGeometry";
import {dockLayoutOf, dockSplit, dockStack, MAX_SHARE, MIN_SHARE} from "../../engine/ui/dock/dockLayout";
import type {DockLayout} from "../../engine/ui/dock/dockLayout";
import {SPLITTER_THICKNESS_PX} from "../model/dockScreenGeometry";
import type {DockViewHome} from "./dockView";
import {BLUEPRINT_PANEL, BOTTOM_PANELS, clientOfView, clientViewId, DEFAULT_BOTTOM_PANEL, dockPanelKindOf, dockPanelTitle, FIRST_CLIENT, isClientViewId} from "../project/dockPanelIds";
import type {ClientViewId, DockPanelId, DockPanelKind} from "../project/dockPanelIds";
import {DOCK_PANEL_TITLES} from "../project/dockPanelTitles";

export {DOCK_LAYOUT_STORAGE_KEY} from "../project/dockWindows";
export const CLIENT_VIEW_TITLE = "Client";
export const NETWORK_PANEL: DockPanelKind = "network";
export const SYSTEMS_PANEL: DockPanelKind = "systems";
export const ENTITY_SYSTEMS_PANEL: DockPanelKind = "entitySystems";
export const UI_VIEW_PANEL: DockPanelKind = "ui";
export const HIERARCHY_WIDTH_PX = 260;
export const INSPECTOR_WIDTH_PX = 340;
export const BOTTOM_HEIGHT_PX = 220;
export const MIN_SIDE_PANEL_WIDTH_PX = 140;
export const MIN_PANEL_HEIGHT_PX = 90;
export const MIN_VIEW_WIDTH_PX = 120;
export const MIN_VIEW_HEIGHT_PX = 120;
export const REFERENCE_DOCK_AREA: DockSize = {width: 1600, height: 860};

const SIDE_PANEL_MINIMUM: DockSize = {width: MIN_SIDE_PANEL_WIDTH_PX, height: MIN_PANEL_HEIGHT_PX};
const VIEW_MINIMUM: DockSize = {width: MIN_VIEW_WIDTH_PX, height: MIN_VIEW_HEIGHT_PX};
const SPLIT_VIEWS = 2;
const WHOLE = 1;
const HIERARCHY_COLUMN_SPLITTERS = 2;

export const DOCK_PANEL_MINIMUMS: Readonly<Record<DockPanelKind, DockSize>> = {
    hierarchy: SIDE_PANEL_MINIMUM,
    systems: SIDE_PANEL_MINIMUM,
    inspector: SIDE_PANEL_MINIMUM,
    entitySystems: SIDE_PANEL_MINIMUM,
    scene: VIEW_MINIMUM,
    game: VIEW_MINIMUM,
    ui: VIEW_MINIMUM,
    blueprint: VIEW_MINIMUM,
    project: SIDE_PANEL_MINIMUM,
    console: SIDE_PANEL_MINIMUM,
    history: SIDE_PANEL_MINIMUM,
    settings: SIDE_PANEL_MINIMUM,
    assets: SIDE_PANEL_MINIMUM,
    network: SIDE_PANEL_MINIMUM,
};

function bottomHomes(panel: DockPanelKind): DockViewHome[] {
    return [
        ...BOTTOM_PANELS.filter(other => other !== panel).map(other => ({withPanel: other})),
        {nextTo: "scene", edge: "bottom", sizePx: BOTTOM_HEIGHT_PX},
        {nextTo: "game", edge: "bottom", sizePx: BOTTOM_HEIGHT_PX},
        {rootEdge: "bottom", sizePx: BOTTOM_HEIGHT_PX},
    ];
}

const HIERARCHY_HOMES: readonly DockViewHome[] = [
    {nextTo: "scene", edge: "left", sizePx: HIERARCHY_WIDTH_PX},
    {nextTo: "game", edge: "left", sizePx: HIERARCHY_WIDTH_PX},
    {rootEdge: "left", sizePx: HIERARCHY_WIDTH_PX},
];

const INSPECTOR_HOMES: readonly DockViewHome[] = [{rootEdge: "right", sizePx: INSPECTOR_WIDTH_PX}];

export const DOCK_PANEL_HOMES: Readonly<Record<DockPanelKind, readonly DockViewHome[]>> = {
    hierarchy: HIERARCHY_HOMES,
    systems: [{withPanel: "hierarchy"}, ...HIERARCHY_HOMES],
    inspector: INSPECTOR_HOMES,
    entitySystems: [{withPanel: "inspector"}, ...INSPECTOR_HOMES],
    scene: [{nextTo: "game", edge: "left"}, {nextTo: "hierarchy", edge: "right"}, {rootEdge: "top"}],
    game: [{nextTo: "scene", edge: "right"}, {nextTo: "hierarchy", edge: "right"}, {rootEdge: "top"}],
    ui: [{withPanel: "scene"}, {withPanel: "game"}, {nextTo: "hierarchy", edge: "right"}, {rootEdge: "top"}],
    blueprint: [{withPanel: "game"}, {nextTo: "scene", edge: "right"}, {nextTo: "hierarchy", edge: "right"}, {rootEdge: "top"}],
    project: bottomHomes("project"),
    console: bottomHomes("console"),
    history: bottomHomes("history"),
    settings: bottomHomes("settings"),
    assets: bottomHomes("assets"),
    network: bottomHomes("network"),
};

const SECOND_CLIENT = FIRST_CLIENT + 1;
const THIRD_CLIENT = SECOND_CLIENT + 1;
const FOURTH_CLIENT = THIRD_CLIENT + 1;
const CLIENT_VIEW_FALLBACK_HOMES: readonly DockViewHome[] = [{withPanel: "game"}, {rootEdge: "right"}];
const CLIENT_VIEW_HOMES: ReadonlyMap<number, readonly DockViewHome[]> = new Map([
    [FIRST_CLIENT, [{nextTo: "game", edge: "right"}, ...CLIENT_VIEW_FALLBACK_HOMES]],
    [SECOND_CLIENT, [{nextTo: clientViewId(FIRST_CLIENT), edge: "bottom"}, ...CLIENT_VIEW_FALLBACK_HOMES]],
    [THIRD_CLIENT, [{nextTo: "game", edge: "bottom"}, ...CLIENT_VIEW_FALLBACK_HOMES]],
    [FOURTH_CLIENT, [{nextTo: clientViewId(THIRD_CLIENT), edge: "right"}, ...CLIENT_VIEW_FALLBACK_HOMES]],
]);

export function clientViewTitle(view: ClientViewId): string {
    return `${CLIENT_VIEW_TITLE} ${clientOfView(view)}`;
}

export function dockPanelTitleOf(panel: DockPanelId): string {
    if (isClientViewId(panel)) return clientViewTitle(panel);
    return dockPanelTitle(panel, DOCK_PANEL_TITLES[dockPanelKindOf(panel)]);
}

export function dockPanelMinimumOf(panel: DockPanelId): DockSize {
    return DOCK_PANEL_MINIMUMS[dockPanelKindOf(panel)];
}

export function dockPanelHomesOf(panel: DockPanelId): readonly DockViewHome[] {
    if (isClientViewId(panel)) return CLIENT_VIEW_HOMES.get(clientOfView(panel)) ?? CLIENT_VIEW_FALLBACK_HOMES;
    return DOCK_PANEL_HOMES[dockPanelKindOf(panel)];
}

function shareOf(sizePx: number, availablePx: number): number {
    if (!(availablePx > 0)) return MIN_SHARE;
    return Math.max(MIN_SHARE, Math.min(MAX_SHARE, sizePx / availablePx));
}

function usableArea(area: DockSize): DockSize {
    return area.width > 0 && area.height > 0 ? area : REFERENCE_DOCK_AREA;
}

export function defaultDockLayout(area: DockSize = REFERENCE_DOCK_AREA): DockLayout<DockPanelId> {
    const {width: widthPx, height: heightPx} = usableArea(area);
    const inspectorShare = shareOf(INSPECTOR_WIDTH_PX, widthPx - SPLITTER_THICKNESS_PX);
    const leftWidthPx = (widthPx - SPLITTER_THICKNESS_PX) * (WHOLE - inspectorShare);
    const hierarchyShare = shareOf(HIERARCHY_WIDTH_PX, leftWidthPx - HIERARCHY_COLUMN_SPLITTERS * SPLITTER_THICKNESS_PX);
    const viewShare = (WHOLE - hierarchyShare) / SPLIT_VIEWS;
    const bottomShare = shareOf(BOTTOM_HEIGHT_PX, heightPx - SPLITTER_THICKNESS_PX);
    const views = dockSplit<DockPanelId>("split-3", "row", [
        dockStack("stack-4", ["hierarchy", SYSTEMS_PANEL]),
        dockStack<DockPanelId>("stack-5", ["scene", UI_VIEW_PANEL]),
        dockStack<DockPanelId>("stack-6", ["game", BLUEPRINT_PANEL]),
    ], [hierarchyShare, viewShare, viewShare]);
    const left = dockSplit("split-2", "column", [views, dockStack("stack-7", BOTTOM_PANELS, DEFAULT_BOTTOM_PANEL)], [WHOLE - bottomShare, bottomShare]);
    return dockLayoutOf(dockSplit("split-1", "row", [left, dockStack("stack-8", ["inspector", ENTITY_SYSTEMS_PANEL])], [WHOLE - inspectorShare, inspectorShare]));
}
