import type {DockPanelId} from "../project/dockPanelIds";
import {choiceEntries, commandEntry, commandEntryFor, MENU_SEPARATOR, submenuEntry} from "./commandMenuEntries";
import type {MenuEntry} from "./commandMenuEntries";
import type {EditorCommands} from "./editorCommandSet";
import {gameViewAspectOf} from "./gameViewAspect";
import type {EditorSceneTab} from "./sceneDocuments";
import {SNAP_KIND_LABELS, SNAP_KINDS, snapStepText} from "./snapSteps";
import type {SnapKind, SnapStepChoice} from "./snapSteps";

const SNAP_SUBMENU_PREFIX = "snap.";
const ADD_TAB_LABEL = "Add Tab";
const ADD_TAB_SUBMENU = "addTab";

export function dockTabMenu(commands: EditorCommands, panel: DockPanelId, addablePanels: readonly DockPanelId[], leading: readonly MenuEntry[] = []): MenuEntry[] {
    const window = commands.window;
    return [
        ...leading,
        MENU_SEPARATOR,
        commandEntryFor(window.closePanel, panel),
        commandEntryFor(window.maximizePanel, panel),
        MENU_SEPARATOR,
        commandEntryFor(window.floatPanel, panel),
        commandEntryFor(window.dockPanel, panel),
        MENU_SEPARATOR,
        submenuEntry(ADD_TAB_SUBMENU, ADD_TAB_LABEL, addablePanels.map(added => commandEntryFor(window.addPanel, {panel: added, beside: panel}))),
    ];
}

export function sceneTabMenu(commands: EditorCommands, tab: EditorSceneTab, active: boolean): MenuEntry[] {
    const entries: MenuEntry[] = active ? [commandEntry(commands.file.save), commandEntry(commands.file.saveAs), MENU_SEPARATOR] : [];
    entries.push(commandEntryFor(commands.scene.closeTab, tab));
    return entries;
}

function snapKindEntries(commands: EditorCommands, kind: SnapKind): MenuEntry[] {
    return choiceEntries(commands.tools.snapStep, snapStepText, (choice: SnapStepChoice) => choice.kind === kind);
}

export function snapMenu(commands: EditorCommands): MenuEntry[] {
    return SNAP_KINDS.map(kind => submenuEntry(`${SNAP_SUBMENU_PREFIX}${kind}`, `${SNAP_KIND_LABELS[kind]} step`, snapKindEntries(commands, kind)));
}

export function gameViewAspectMenu(commands: EditorCommands): MenuEntry[] {
    return choiceEntries(commands.view.gameViewAspect, id => gameViewAspectOf(id).label);
}
