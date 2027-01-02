import type {DockPanelKind} from "./dockPanelIds";

export const DOCK_PANEL_TITLES: Readonly<Record<DockPanelKind, string>> = {
    hierarchy: "Hierarchy",
    systems: "System Hierarchy",
    inspector: "Inspector",
    entitySystems: "Entity Systems",
    scene: "Scene",
    game: "Game",
    ui: "UI",
    blueprint: "Blueprint",
    code: "Code",
    project: "Project",
    console: "Console",
    history: "History",
    settings: "Settings",
    assets: "Data Assets",
    network: "Network",
};
