import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {hexColorText, KEYBOARD_FOCUS, UiBox, UiColorField, UiFocus, UiTextField} from "@jsengine/engine/ui";
import type {UiEvents} from "@jsengine/engine/ui";
import type {FileTypeIcons} from "../../model/fileTypeIcons";
import {NO_TEXT, showDisabled, showEnabled, showText} from "./dialogTree";
import {EditorAppDialogSystem} from "./dialogSystem";
import type {EditorAppDialogKind} from "./editorAppDialogs";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppProject} from "./editorAppProject";
import {iconRgbOf, spawnFileIconsModal, spawnFileTypeRows} from "./fileIconsModal";
import type {FileIconsModal, FileTypeRowParts, FileTypeRows} from "./fileIconsModal";
import {badgeBackgroundOf} from "./projectItemLook";
import {destroyUiTrees} from "./uiTrees";

const NOT_SHOWN = -1;
const NO_ROWS = undefined;
const LISTED_SEPARATOR = "\n";
const LAST = -1;

function listedTypesOf(icons: FileTypeIcons): string {
    return icons.rows().map(row => row.fileType).join(LISTED_SEPARATOR);
}

export class EditorAppFileIconsSystem extends EditorAppDialogSystem<FileIconsModal> {
    protected readonly kind: EditorAppDialogKind = "fileIcons";
    private _rows: FileTypeRows | undefined = NO_ROWS;
    private _listedTypes: string | undefined;
    private _shownVersion = NOT_SHOWN;
    private _problem = NO_TEXT;
    private _addedOrNone: string | undefined;

    protected spawn(): FileIconsModal {
        this._rows = NO_ROWS;
        this._listedTypes = undefined;
        this._shownVersion = NOT_SHOWN;
        this._problem = NO_TEXT;
        this._addedOrNone = undefined;
        return spawnFileIconsModal(this.world);
    }

    protected override forgotten(): void {
        this._rows = NO_ROWS;
    }

    protected follow(shown: FileIconsModal, events: UiEvents, project: EditorAppProject): void {
        const icons = project.fileIcons;
        if (events.clicked(shown.close)) {
            this.close();
            return;
        }
        this.focusAdded();
        for (const row of this._rows?.rows ?? []) this.followRow(row, events, icons);
        if (events.clicked(shown.resetAll)) icons.resetAll();
        const enterOnSuffix = events.submitted(shown.addSuffix) && !events.of("blur").some(blur => blur.target === shown.addSuffix);
        if (events.clicked(shown.add) || enterOnSuffix) this.addTyped(shown, icons);
        if (icons.version !== this._shownVersion) this.showChanged(shown, icons);
        showText(this.world, shown.addProblem, this._problem);
        showEnabled(this.world, shown.addProblem, this._problem !== NO_TEXT);
    }

    private followRow(row: FileTypeRowParts, events: UiEvents, icons: FileTypeIcons): void {
        const entityManager = this.entityManager;
        if (events.submitted(row.text)) {
            const field = entityManager.getComponent<UiTextField>(row.text, UiTextField);
            if (field !== undefined) {
                icons.setText(row.fileType, field.text);
                field.text = icons.iconOf(row.fileType).text;
            }
        }
        const color = events.changed(row.color) ? entityManager.getComponent<UiColorField>(row.color, UiColorField) : undefined;
        if (color !== undefined && !color.mixed) icons.setBackground(row.fileType, hexColorText(color.value));
        if (events.clicked(row.reset)) icons.reset(row.fileType);
        if (row.removeOrNone !== undefined && events.clicked(row.removeOrNone)) icons.remove(row.fileType);
    }

    private addTyped(shown: FileIconsModal, icons: FileTypeIcons): void {
        const field = this.entityManager.getComponent<UiTextField>(shown.addSuffix, UiTextField);
        if (field === undefined) return;
        const problem = icons.add(field.text);
        this._problem = problem ?? NO_TEXT;
        if (problem !== undefined) return;
        this._addedOrNone = icons.rows().at(LAST)?.fileType;
        field.text = NO_TEXT;
    }

    private focusAdded(): void {
        const added = this._rows?.rows.find(row => row.fileType === this._addedOrNone);
        if (added === undefined || !this.entityManager.exists(added.text)) return;
        this._addedOrNone = undefined;
        this.world.resources.getOrCreate(UiFocus).focus(added.text, KEYBOARD_FOCUS);
    }

    private showChanged(shown: FileIconsModal, icons: FileTypeIcons): void {
        if (listedTypesOf(icons) !== this._listedTypes) this.rebuild(shown, icons);
        else this.showIcons(icons);
    }

    private rebuild(shown: FileIconsModal, icons: FileTypeIcons): void {
        const rows = this._rows;
        if (rows !== undefined) destroyUiTrees(this.world, commandBufferOf(this.world), [rows.root]);
        this._rows = spawnFileTypeRows(this.world, shown.list, icons.rows(), editorAppLookOf(this.world));
        this._listedTypes = listedTypesOf(icons);
        this._shownVersion = icons.version;
    }

    private showIcons(icons: FileTypeIcons): void {
        this._shownVersion = icons.version;
        const entityManager = this.entityManager, focused = this.world.resources.getOrCreate(UiFocus).focused;
        for (const row of this._rows?.rows ?? []) {
            const icon = icons.iconOf(row.fileType), background = badgeBackgroundOf(icon), rgb = iconRgbOf(icon);
            const box = entityManager.getComponent<UiBox>(row.preview, UiBox);
            if (box !== undefined && box.background !== background) box.background = background;
            showText(this.world, row.previewText, icon.text);
            const field = entityManager.getComponent<UiTextField>(row.text, UiTextField);
            if (field !== undefined && focused !== row.text && field.text !== icon.text) field.text = icon.text;
            const color = entityManager.getComponent<UiColorField>(row.color, UiColorField);
            if (color !== undefined && color.value !== rgb) color.value = rgb;
            showDisabled(this.world, row.reset, !icons.isChanged(row.fileType));
        }
    }
}
