import {DOCK_PANEL_KINDS, dockPanelKindOf} from "../project/dockPanelIds";
import type {DockPanelId, DockPanelKind} from "../project/dockPanelIds";
import {DOCK_PANEL_TITLES} from "../project/dockPanelTitles";
import {hookedCommand, isUnavailable} from "./commandHooks";
import type {CommandHook, UnavailableHook} from "./commandHooks";
import type {Command, CommandRegistry} from "./commandRegistry";
import {recordOf} from "./recordOf";

export interface DockPanelAddition {
    readonly panel: DockPanelId;
    readonly beside: DockPanelId;
}

export interface WindowCommands {
    readonly panels: Readonly<Record<DockPanelKind, Command<void>>>;
    readonly newSceneView: Command<void>;
    readonly closePanel: Command<DockPanelId>;
    readonly maximizePanel: Command<DockPanelId>;
    readonly addPanel: Command<DockPanelAddition>;
    readonly floatPanel: Command<DockPanelId>;
    readonly dockPanel: Command<DockPanelId>;
    readonly resetLayout: Command<void>;
}

export interface DockMaximizing {
    panelMaximized(panel: DockPanelId): boolean;

    toggleMaximized(panel: DockPanelId): void;
}

export interface DockFloating {
    panelFloating(panel: DockPanelId): boolean;

    panelHasOwnWindow(panel: DockPanelId): boolean;

    floatPanel(panel: DockPanelId): void;

    dockPanel(panel: DockPanelId): void;
}

export interface WindowCommandHooks {
    readonly newSceneView: CommandHook;
    readonly maximizing: DockMaximizing | UnavailableHook;
    readonly floating: DockFloating | UnavailableHook;

    showPanel(panel: DockPanelKind): void;

    panelOpen(panel: DockPanelId): boolean;

    closePanel(panel: DockPanelId): void;

    addPanelBeside(panel: DockPanelId, besidePanel: DockPanelId): void;

    resetLayout(): void;
}

export const WINDOW_CATEGORY = "Window";
export const PANEL_CLOSED_REASON = "The panel is closed";
export const PANEL_ALREADY_OPEN_REASON = "The panel is already open";
export const PANEL_HAS_OWN_WINDOW_REASON = "The tab already has a window of its own";
export const PANEL_DOCKED_REASON = "The tab is already in the main window";

type PanelMove = "float" | "dock";

const FLOAT: PanelMove = "float";
const DOCK: PanelMove = "dock";

function panelMoveProblem(floating: DockFloating, panel: DockPanelId, move: PanelMove): string | undefined {
    if (move === FLOAT) return floating.panelHasOwnWindow(panel) ? PANEL_HAS_OWN_WINDOW_REASON : undefined;
    return floating.panelFloating(panel) ? undefined : PANEL_DOCKED_REASON;
}

function panelMoveCommand(registry: CommandRegistry, id: string, label: string, floating: DockFloating | UnavailableHook, openProblem: (panel: DockPanelId) => string | undefined, move: PanelMove): Command<DockPanelId> {
    return registry.addTargeted<DockPanelId>({
        id, category: WINDOW_CATEGORY, label,
        disabledReason: panel => openProblem(panel) ?? (isUnavailable(floating) ? floating.unavailableReason : panelMoveProblem(floating, panel, move)),
        run: panel => {
            if (isUnavailable(floating)) return;
            if (move === FLOAT) floating.floatPanel(panel);
            else floating.dockPanel(panel);
        },
    });
}

export function registerWindowCommands(registry: CommandRegistry, hooks: WindowCommandHooks): WindowCommands {
    const openProblem = (panel: DockPanelId): string | undefined => hooks.panelOpen(panel) ? undefined : PANEL_CLOSED_REASON;
    const maximizing = hooks.maximizing;
    return {
        panels: recordOf(DOCK_PANEL_KINDS, panel => registry.add({id: `window.${panel}`, category: WINDOW_CATEGORY, label: DOCK_PANEL_TITLES[panel], run: () => hooks.showPanel(panel)})),
        newSceneView: hookedCommand(registry, {id: "window.newSceneView", category: WINDOW_CATEGORY, label: "New Scene View"}, hooks.newSceneView),
        closePanel: registry.addTargeted<DockPanelId>({id: "window.closeTab", category: WINDOW_CATEGORY, label: "Close Tab", disabledReason: openProblem, run: panel => hooks.closePanel(panel)}),
        maximizePanel: registry.addTargeted<DockPanelId>({
            id: "window.maximize", category: WINDOW_CATEGORY, label: "Maximize",
            checked: panel => !isUnavailable(maximizing) && maximizing.panelMaximized(panel),
            disabledReason: panel => openProblem(panel) ?? (isUnavailable(maximizing) ? maximizing.unavailableReason : undefined),
            run: panel => {
                if (!isUnavailable(maximizing)) maximizing.toggleMaximized(panel);
            },
        }),
        addPanel: registry.addTargeted<DockPanelAddition>({
            id: "window.addTab", category: WINDOW_CATEGORY, label: "Add Tab",
            labelFor: addition => DOCK_PANEL_TITLES[dockPanelKindOf(addition.panel)],
            disabledReason: addition => hooks.panelOpen(addition.panel) ? PANEL_ALREADY_OPEN_REASON : openProblem(addition.beside),
            run: addition => hooks.addPanelBeside(addition.panel, addition.beside),
        }),
        floatPanel: panelMoveCommand(registry, "window.floatTab", "Float Tab", hooks.floating, openProblem, FLOAT),
        dockPanel: panelMoveCommand(registry, "window.dockTab", "Dock Tab", hooks.floating, openProblem, DOCK),
        resetLayout: registry.add({id: "window.resetLayout", category: WINDOW_CATEGORY, label: "Reset Layout", run: () => hooks.resetLayout()}),
    };
}
