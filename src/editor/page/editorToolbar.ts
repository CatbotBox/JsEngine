import {commandButton, dropdownButton} from "./commandButtons";
import type {MenuEntry} from "../model/commandMenuEntries";
import {createElement} from "./dom";
import type {EditorCommands} from "../model/editorCommandSet";
import {gameViewAspectMenu, snapMenu} from "../model/editorMenus";
import {EDITOR_TOOLS} from "../model/editorTools";
import type {EditorWorkspace} from "../model/editorWorkspace";
import {playStateText, worldStoppedReason, worldStoppedText} from "../model/playModeRules";
import {GAME_VIEW_OPTIONS} from "../model/gameViewOptions";
import {HANDLE_POSITION_LABELS, HANDLE_ROTATION_LABELS} from "../model/handleModes";
import type {HandleModes} from "../model/handleModes";
import {
    ASPECT_TITLE,
    GAME_VIEW_OPTION_BUTTON_TEXT,
    GAME_VIEW_OPTION_HINTS,
    HANDLE_POSITION_HINT,
    HANDLE_ROTATION_HINT,
    PAUSE_HINT,
    PLAY_HINT,
    SNAP_HINT,
    SNAP_STEPS_TEXT,
    SNAP_STEPS_TITLE,
    STEP_HINT,
    TARGET_TITLE,
    TOOL_HINTS,
} from "../model/toolbarTexts";
import {EDITOR_TITLE_HOOK} from "../project/editorUiHooks";
import type {DropdownId} from "../project/editorUiHooks";

const ERROR_CLASS = "error";
const WARNING_CLASS = "warn";
const DIRTY_MARK = " *";
const TITLE_SEPARATOR = " - ";
const NOT_SAVED_TITLE = "Not saved yet";
const DROPDOWN_IDS: Readonly<Record<DropdownId, DropdownId>> = {snapSteps: "snapSteps", gameTarget: "gameTarget", gameViewAspect: "gameViewAspect"};

export function editorTitleText(projectName: string, documentName: string, dirty: boolean): string {
    const document = `${documentName}${dirty ? DIRTY_MARK : ""}`;
    return projectName.length === 0 ? document : `${projectName}${TITLE_SEPARATOR}${document}`;
}

export interface ToolbarOptions {
    gameViewAspectLabel(): string;

    gameTargetLabel(): string;

    gameTargetMenu(): readonly MenuEntry[] | undefined;

    handleModes(): HandleModes;
}

function toolbarGroup(document: Document, className: string, ariaLabel: string, controls: readonly HTMLElement[]): HTMLElement {
    const group = createElement(document, "div", `toolbar-group ${className}`);
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", ariaLabel);
    group.append(...controls);
    return group;
}

export function buildToolbar(container: HTMLElement, commands: EditorCommands, options: ToolbarOptions): void {
    const document = container.ownerDocument;
    const registry = commands.registry;
    const tools = EDITOR_TOOLS.map(tool => commandButton(document, registry, commands.tools.tools[tool], {className: `toolbar-tool tool-${tool}`, hint: TOOL_HINTS[tool]}));
    const handles = [
        commandButton(document, registry, commands.tools.handlePosition, {className: "toolbar-handle-position", text: () => HANDLE_POSITION_LABELS[options.handleModes().position], hint: HANDLE_POSITION_HINT}),
        commandButton(document, registry, commands.tools.handleRotation, {className: "toolbar-handle-rotation", text: () => HANDLE_ROTATION_LABELS[options.handleModes().rotation], hint: HANDLE_ROTATION_HINT}),
    ];
    const snap = [
        commandButton(document, registry, commands.tools.snap, {className: "toolbar-snap", hint: SNAP_HINT}),
        dropdownButton(document, registry, {id: DROPDOWN_IDS.snapSteps, className: "toolbar-snap-steps", title: SNAP_STEPS_TITLE, text: () => SNAP_STEPS_TEXT, entries: () => snapMenu(commands)}),
    ];
    const playback = [
        commandButton(document, registry, commands.play.play, {className: "toolbar-play", hint: PLAY_HINT}),
        commandButton(document, registry, commands.play.pause, {className: "toolbar-pause", hint: PAUSE_HINT}),
        commandButton(document, registry, commands.play.step, {className: "toolbar-step", hint: STEP_HINT}),
    ];
    const target = dropdownButton(document, registry, {
        id: DROPDOWN_IDS.gameTarget,
        className: "toolbar-target",
        title: TARGET_TITLE,
        text: () => options.gameTargetLabel(),
        entries: () => options.gameTargetMenu() ?? [],
        hidden: () => options.gameTargetMenu() === undefined,
    });
    const aspect = dropdownButton(document, registry, {id: DROPDOWN_IDS.gameViewAspect, className: "toolbar-aspect", title: ASPECT_TITLE, text: () => options.gameViewAspectLabel(), entries: () => gameViewAspectMenu(commands)});
    const gameViewToggles = GAME_VIEW_OPTIONS.map(option => commandButton(document, registry, commands.view.gameViewOptions[option], {
        className: `toolbar-game-option game-option-${option}`,
        text: GAME_VIEW_OPTION_BUTTON_TEXT[option],
        hint: GAME_VIEW_OPTION_HINTS[option],
    }));

    const left = createElement(document, "div", "toolbar-section toolbar-left");
    left.append(
        toolbarGroup(document, "toolbar-tools", "Scene tools", tools),
        toolbarGroup(document, "toolbar-handles", "Handle position and rotation", handles),
        toolbarGroup(document, "toolbar-snapping", "Snapping", snap),
    );
    const center = createElement(document, "div", "toolbar-section toolbar-center");
    center.append(toolbarGroup(document, "toolbar-playback", "Play controls", playback));
    const right = createElement(document, "div", "toolbar-section toolbar-right");
    right.append(toolbarGroup(document, "toolbar-game", "Game target and view", [target, aspect, ...gameViewToggles]));
    container.replaceChildren(left, center, right);
}

export class EditorStatusView {
    private readonly title: HTMLElement;
    private readonly mode: HTMLElement;
    private readonly stopped: HTMLElement;
    private readonly status: HTMLOutputElement;

    public constructor(container: HTMLElement, private readonly workspace: EditorWorkspace) {
        const document = container.ownerDocument;
        this.title = createElement(document, "span", "toolbar-title");
        this.title.setAttribute(EDITOR_TITLE_HOOK, "");
        this.mode = createElement(document, "span", "toolbar-mode");
        this.stopped = createElement(document, "span", "toolbar-stopped");
        this.stopped.hidden = true;
        this.status = createElement(document, "output", "toolbar-status");
        this.status.setAttribute("role", "status");
        this.status.setAttribute("aria-live", "polite");
        container.replaceChildren(this.title, this.status, this.mode, this.stopped);

        workspace.on("state", () => this.showState());
        workspace.on("document", () => this.showTitle());
        workspace.on("status", () => this.showStatus());
        this.showState();
        this.showTitle();
        this.showStatus();
    }

    private showState(): void {
        const {mode, gameplayTicks, worldStoppedError} = this.workspace;
        const stopped = worldStoppedError !== null;
        this.mode.textContent = playStateText({mode, gameplayTicks});
        this.mode.dataset.mode = mode;
        this.stopped.hidden = !stopped;
        this.stopped.textContent = stopped ? worldStoppedText(worldStoppedError) : "";
        this.stopped.title = worldStoppedReason(worldStoppedError) ?? "";
    }

    private showTitle(): void {
        const scenes = this.workspace.scenes;
        const tab = scenes.activeTab;
        const text = editorTitleText(this.workspace.session.project.name, tab.name, tab.dirty);
        this.title.textContent = text;
        this.title.title = scenes.activeEntry()?.path ?? NOT_SAVED_TITLE;
        this.title.ownerDocument.title = text;
    }

    private showStatus(): void {
        const {level, text} = this.workspace.status;
        this.status.classList.toggle(ERROR_CLASS, level === "error");
        this.status.classList.toggle(WARNING_CLASS, level === "warn");
        this.status.textContent = text;
        this.status.title = text;
    }
}
