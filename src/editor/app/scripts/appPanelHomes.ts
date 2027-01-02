import type {DockHome} from "@jsengine/engine/ui";
import {BOTTOM_PANELS, dockPanelKindOf} from "../../project/dockPanelIds";
import type {DockPanelId, DockPanelKind} from "../../project/dockPanelIds";
import {BOTTOM_SHARE, HIERARCHY_SHARE, INSPECTOR_SHARE} from "./appDockLayout";

type AppDockHome = DockHome<DockPanelId>;

function bottomHomes(panel: DockPanelKind): AppDockHome[] {
    return [
        ...BOTTOM_PANELS.filter(other => other !== panel).map(other => ({withPanel: other})),
        {nextTo: "scene", edge: "bottom", share: BOTTOM_SHARE},
        {nextTo: "game", edge: "bottom", share: BOTTOM_SHARE},
        {rootEdge: "bottom", share: BOTTOM_SHARE},
    ];
}

const HIERARCHY_HOMES: readonly AppDockHome[] = [
    {nextTo: "scene", edge: "left", share: HIERARCHY_SHARE},
    {nextTo: "game", edge: "left", share: HIERARCHY_SHARE},
    {rootEdge: "left", share: HIERARCHY_SHARE},
];

const INSPECTOR_HOMES: readonly AppDockHome[] = [{rootEdge: "right", share: INSPECTOR_SHARE}];

const APP_PANEL_HOMES: Readonly<Record<DockPanelKind, readonly AppDockHome[]>> = {
    hierarchy: HIERARCHY_HOMES,
    systems: [{withPanel: "hierarchy"}, ...HIERARCHY_HOMES],
    inspector: INSPECTOR_HOMES,
    entitySystems: [{withPanel: "inspector"}, ...INSPECTOR_HOMES],
    scene: [{nextTo: "game", edge: "left"}, {nextTo: "hierarchy", edge: "right"}, {rootEdge: "top"}],
    game: [{nextTo: "scene", edge: "right"}, {nextTo: "hierarchy", edge: "right"}, {rootEdge: "top"}],
    ui: [{withPanel: "scene"}, {withPanel: "game"}, {nextTo: "hierarchy", edge: "right"}, {rootEdge: "top"}],
    blueprint: [{withPanel: "game"}, {nextTo: "scene", edge: "right"}, {nextTo: "hierarchy", edge: "right"}, {rootEdge: "top"}],
    code: [{withPanel: "scene"}, {withPanel: "game"}, {nextTo: "hierarchy", edge: "right"}, {rootEdge: "top"}],
    project: bottomHomes("project"),
    console: bottomHomes("console"),
    history: bottomHomes("history"),
    settings: bottomHomes("settings"),
    assets: bottomHomes("assets"),
    network: bottomHomes("network"),
};

export function appPanelHomesOf(panel: DockPanelId): readonly AppDockHome[] {
    return APP_PANEL_HOMES[dockPanelKindOf(panel)];
}
