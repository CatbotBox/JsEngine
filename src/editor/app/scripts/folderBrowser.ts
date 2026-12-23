import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {closeUiModal, KEYBOARD_FOCUS, selectListRows, UiEvents, UiFocus, UiList, UiListSelection, WITHOUT_CANCEL} from "@jsengine/engine/ui";
import type {FolderPicking} from "../../model/folderPicking";
import {NO_TEXT, showEnabled, showText} from "./dialogTree";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {spawnFolderBrowserModal} from "./folderBrowserModal";
import type {FolderBrowserModal} from "./folderBrowserModal";
import {widgetOf} from "./inspectorDrawer";
import {EditorAppNewProjectSystem} from "./newProject";
import {EditorAppStartScreenSystem} from "./startScreen";

const NO_VERSION = -1;
const NO_SELECTION: readonly number[] = [];

export class EditorAppFolderBrowserSystem extends EditorAppSystem {
    private _shown: FolderBrowserModal | undefined;
    private _spawned = false;
    private _shownVersion = NO_VERSION;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppStartScreenSystem, EditorAppNewProjectSystem];
    }

    onUpdate(): void {
        const folders = this.world.resources.tryGet(EditorAppProject)?.start?.folders;
        if (folders === undefined) return;
        const shown = this._shown, listing = folders.listing;
        if (shown === undefined) {
            if (listing !== undefined) this._shown = spawnFolderBrowserModal(this.world, listing.roots);
            return;
        }
        if (!this.entityManager.exists(shown.modal)) {
            if (this._spawned) this.dismiss(folders);
            return;
        }
        if (listing === undefined) {
            closeUiModal(this.world, shown.modal, WITHOUT_CANCEL);
            this.forget();
            return;
        }
        if (!this._spawned) this.world.resources.getOrCreate(UiFocus).focus(shown.firstFocus, KEYBOARD_FOCUS);
        this._spawned = true;
        const events = this.world.resources.tryGet(UiEvents);
        if (events !== undefined) this.follow(shown, events, folders);
        this.show(shown, folders);
    }

    private follow(shown: FolderBrowserModal, events: UiEvents, folders: FolderPicking): void {
        for (const activation of events.of("activate")) {
            if (activation.target === shown.list) void folders.go(folders.pathAt(activation.index));
        }
        for (const place of shown.places) {
            if (events.clicked(place.button)) void folders.go(place.path);
        }
        if (events.clicked(shown.choose)) folders.choose(this.selectedRow(shown.list));
        if (events.clicked(shown.cancel)) folders.cancel();
    }

    private show(shown: FolderBrowserModal, folders: FolderPicking): void {
        const list = widgetOf(this.world, shown.list, UiList);
        if (list !== undefined && this._shownVersion !== folders.version) {
            this._shownVersion = folders.version;
            list.rowCount = folders.rows.length;
            selectListRows(this.world, shown.list, NO_SELECTION);
        }
        showText(this.world, shown.path, folders.pathAt(this.selectedRow(shown.list)) ?? NO_TEXT);
        const problem = folders.problem ?? NO_TEXT;
        showText(this.world, shown.problem, problem);
        showEnabled(this.world, shown.problem, problem.length > 0);
    }

    private selectedRow(list: Entity): number | undefined {
        return widgetOf(this.world, list, UiListSelection)?.selected[0];
    }

    private dismiss(folders: FolderPicking): void {
        folders.cancel();
        this.forget();
    }

    private forget(): void {
        this._shown = undefined;
        this._spawned = false;
        this._shownVersion = NO_VERSION;
    }
}
