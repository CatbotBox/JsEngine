import {NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiClipboard, UiEvents, UiFocus, UiHost, UiListSelection, UiTextField, UiTextFieldState} from "@jsengine/engine/ui";
import type {UiClipboardHost} from "@jsengine/engine/ui";
import {EditorAppConsole} from "./components";
import {consoleListCopyText} from "./consoleLines";
import {EditorAppConsoleListSystem} from "./consoleList";
import {EditorAppConsolePanel} from "./consolePanelState";

export const CONSOLE_COPY_SHORTCUT = "console.copy";

const NO_COPY_TEXT = "";
const NO_LINES_VERSION = -1;

export class EditorAppConsoleCopySystem extends System {
    private readonly _lists = this.createEntityQuery([EditorAppConsole, UiListSelection]);
    private _pushedOrNone: string | undefined = undefined;
    private _copiedList: Entity = NULL_ENTITY;
    private _copiedLinesVersion = NO_LINES_VERSION;
    private _copiedSelection: readonly number[] | undefined = undefined;
    private _copiedText = NO_COPY_TEXT;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppConsoleListSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._lists);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const clipboard = resources.tryGet(UiHost)?.clipboard;
        const events = resources.tryGet(UiEvents);
        if (events !== undefined) this.copyOnShortcut(events, clipboard);
        this.pushCopyText(clipboard, resources.tryGet(UiFocus)?.focused ?? NULL_ENTITY);
    }

    override onDisable(): void {
        const clipboard = this.world.resources.tryGet(UiHost)?.clipboard;
        if (this._pushedOrNone !== undefined && clipboard?.setCopyText !== undefined) clipboard.setCopyText(NO_COPY_TEXT);
        this._pushedOrNone = undefined;
    }

    private copyTextOrNone(list: Entity): string | undefined {
        const entityManager = this.entityManager;
        if (list === NULL_ENTITY || !entityManager.exists(list) || !entityManager.hasComponent(list, EditorAppConsole)) return undefined;
        const selection = entityManager.getComponent<UiListSelection>(list, UiListSelection);
        if (selection === undefined) return undefined;
        const panel = this.world.resources.getOrCreate(EditorAppConsolePanel);
        const unchanged = list === this._copiedList && panel.linesVersion === this._copiedLinesVersion && selection.selected === this._copiedSelection;
        if (unchanged) return this._copiedText;
        this._copiedList = list;
        this._copiedLinesVersion = panel.linesVersion;
        this._copiedSelection = selection.selected;
        this._copiedText = consoleListCopyText(panel.lines, selection.selected);
        return this._copiedText;
    }

    private copyOnShortcut(events: UiEvents, clipboard: UiClipboardHost | undefined): void {
        if (clipboard?.nativeEvents === true) return;
        for (const shortcut of events.of("shortcut")) {
            if (shortcut.name !== CONSOLE_COPY_SHORTCUT) continue;
            const text = this.copyTextOrNone(shortcut.target);
            if (text === undefined || text.length === 0) continue;
            this.world.resources.getOrCreate(UiClipboard).text = text;
            clipboard?.writeText?.(text);
        }
    }

    private pushCopyText(clipboard: UiClipboardHost | undefined, focused: Entity): void {
        if (clipboard?.nativeEvents !== true || clipboard.setCopyText === undefined) return;
        const text = this.copyTextOrNone(focused);
        if (text !== undefined) {
            if (text !== this._pushedOrNone) clipboard.setCopyText(text);
            this._pushedOrNone = text;
            return;
        }
        if (this._pushedOrNone === undefined) return;
        this._pushedOrNone = undefined;
        clipboard.setCopyText(this.focusedFieldSelection(focused));
    }

    private focusedFieldSelection(focused: Entity): string {
        const entityManager = this.entityManager;
        if (focused === NULL_ENTITY || !entityManager.exists(focused) || !entityManager.hasComponent(focused, UiTextField)) return NO_COPY_TEXT;
        return entityManager.getComponent<UiTextFieldState>(focused, UiTextFieldState)?.editing?.selectedText ?? NO_COPY_TEXT;
    }
}
