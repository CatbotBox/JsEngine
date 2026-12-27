import {commandBufferOf} from "@jsengine/engine/core";
import {KEYBOARD_FOCUS, UiBox, UiColorField, UiFocus, UiImage, UiPicker, UiSize, UiText, UiTextField} from "@jsengine/engine/ui";
import type {UiEvents} from "@jsengine/engine/ui";
import {filesWithSuffixes} from "../../model/assetChoices";
import type {FileTypeIcons} from "../../model/fileTypeIcons";
import {pictureLabel} from "../../model/fileTypeIconTexts";
import {hexColorText} from "@jsengine/engine/rendering";
import {IMAGE_EXTENSIONS} from "../../model/projectFiles";
import {NO_TEXT, showDisabled, showEnabled, showText} from "./dialogTree";
import {EditorAppDialogSystem} from "./dialogSystem";
import type {EditorAppDialogKind} from "./editorAppDialogs";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppProject} from "./editorAppProject";
import {pictureChoicesOf, PREVIEW_PICTURE, previewColorsOf, spawnFileIconsModal, spawnFileTypeRows} from "./fileIconsModal";
import type {FileIconsModal, FileTypeRowParts, FileTypeRows, PictureChoice, RowPreviewOf} from "./fileIconsModal";
import {filePictureOf, iconRgbOf, projectImagesOf, showPictureIn} from "./projectItemLook";
import {EditorAppProjectPanel} from "./projectPanelResource";
import {destroyUiTrees} from "./uiTrees";
import {enteredWithKey} from "./textFieldEntry";

const NOT_SHOWN = -1;
const NO_ROWS = undefined;
const LISTED_SEPARATOR = "\n";
const LAST = -1;
const NO_PROJECT_IMAGES: readonly string[] = [];

function listedTypesOf(icons: FileTypeIcons): string {
    return icons.rows().map(row => row.fileType).join(LISTED_SEPARATOR);
}

function projectImagesIn(project: EditorAppProject): readonly string[] {
    const panel = project.projectPanel;
    return panel === undefined ? NO_PROJECT_IMAGES : filesWithSuffixes(panel.entries, IMAGE_EXTENSIONS);
}

interface ShownVersions {
    readonly icons: number;
    readonly thumbnails: number;
}

export class EditorAppFileIconsSystem extends EditorAppDialogSystem<FileIconsModal> {
    protected readonly kind: EditorAppDialogKind = "fileIcons";
    private _rows: FileTypeRows | undefined = NO_ROWS;
    private _listedTypes: string | undefined;
    private _shownVersions: ShownVersions = {icons: NOT_SHOWN, thumbnails: NOT_SHOWN};
    private _shownListing = NOT_SHOWN;
    private _choices: readonly PictureChoice[] = [];
    private _problem = NO_TEXT;
    private _addedOrNone: string | undefined;

    protected spawn(): FileIconsModal {
        this._rows = NO_ROWS;
        this._listedTypes = undefined;
        this._shownVersions = {icons: NOT_SHOWN, thumbnails: NOT_SHOWN};
        this._shownListing = NOT_SHOWN;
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
        const enterOnSuffix = enteredWithKey(events, shown.addSuffix);
        if (events.clicked(shown.add) || enterOnSuffix) this.addTyped(shown, icons);
        this.showChoices(project);
        const thumbnails = this.world.resources.getOrCreate(EditorAppProjectPanel).thumbnailsArrived;
        if (icons.version !== this._shownVersions.icons || thumbnails !== this._shownVersions.thumbnails) this.showChanged(shown, project);
        showText(this.world, shown.addProblem, this._problem);
        showEnabled(this.world, shown.addProblem, this._problem !== NO_TEXT);
    }

    private followRow(row: FileTypeRowParts, events: UiEvents, icons: FileTypeIcons): void {
        const entityManager = this.entityManager;
        for (const submit of events.of("submit")) {
            const chosen = submit.target === row.picture ? this._choices[submit.index] : undefined;
            if (chosen !== undefined) icons.setPicture(row.fileType, chosen.picture);
        }
        const color = events.changed(row.color) ? entityManager.getComponent<UiColorField>(row.color, UiColorField) : undefined;
        if (color !== undefined && !color.mixed) icons.setColor(row.fileType, hexColorText(color.value));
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
        if (added === undefined || !this.entityManager.exists(added.picture)) return;
        this._addedOrNone = undefined;
        this.world.resources.getOrCreate(UiFocus).focus(added.picture, KEYBOARD_FOCUS);
    }

    private showChoices(project: EditorAppProject): void {
        const listing = project.projectPanel?.listingVersion ?? NOT_SHOWN;
        if (listing === this._shownListing && this._choices.length > 0) return;
        this._shownListing = listing;
        this._choices = pictureChoicesOf(projectImagesIn(project));
        const items = this._choices.map(choice => choice.item);
        for (const row of this._rows?.rows ?? []) {
            const picker = this.entityManager.getComponent<UiPicker>(row.picture, UiPicker);
            if (picker !== undefined) picker.items = items;
        }
    }

    private showChanged(shown: FileIconsModal, project: EditorAppProject): void {
        const icons = project.fileIcons, previewOf = this.previewOf(project);
        this._shownVersions = {icons: icons.version, thumbnails: this.world.resources.getOrCreate(EditorAppProjectPanel).thumbnailsArrived};
        if (listedTypesOf(icons) !== this._listedTypes) this.rebuild(shown, icons, previewOf);
        else this.showIcons(icons, previewOf);
    }

    private previewOf(project: EditorAppProject): RowPreviewOf {
        const look = editorAppLookOf(this.world), shownPanel = this.world.resources.getOrCreate(EditorAppProjectPanel);
        const projectImageOf = projectImagesOf(project.projectPanel, () => shownPanel.thumbnailsArrived++);
        return row => {
            const pictureOrNone = look.projectItem.pictureOrNone === undefined ? undefined : filePictureOf(row.icon, PREVIEW_PICTURE, projectImageOf);
            return {pictureOrNone, text: row.text, colors: previewColorsOf(row.icon, look)};
        };
    }

    private rebuild(shown: FileIconsModal, icons: FileTypeIcons, previewOf: RowPreviewOf): void {
        const rows = this._rows;
        if (rows !== undefined) destroyUiTrees(this.world, commandBufferOf(this.world), [rows.root]);
        this._rows = spawnFileTypeRows(this.world, shown.list, icons.rows(), this._choices, previewOf);
        this._listedTypes = listedTypesOf(icons);
    }

    private showIcons(icons: FileTypeIcons, previewOf: RowPreviewOf): void {
        const entityManager = this.entityManager, rows = new Map(icons.rows().map(row => [row.fileType, row]));
        for (const row of this._rows?.rows ?? []) {
            const shown = rows.get(row.fileType);
            if (shown === undefined) continue;
            const icon = shown.icon, rgb = iconRgbOf(icon), preview = previewOf(shown);
            const box = entityManager.getComponent<UiBox>(row.preview, UiBox);
            if (box !== undefined && box.background !== preview.colors.background) box.background = preview.colors.background;
            const previewText = row.previewTextOrNone === undefined ? undefined : entityManager.getComponent<UiText>(row.previewTextOrNone, UiText);
            if (previewText !== undefined && previewText.foreground !== preview.colors.foreground) previewText.foreground = preview.colors.foreground;
            const image = row.previewImageOrNone === undefined ? undefined : entityManager.getComponent<UiImage>(row.previewImageOrNone, UiImage);
            const size = row.previewImageOrNone === undefined ? undefined : entityManager.getComponent<UiSize>(row.previewImageOrNone, UiSize);
            if (preview.pictureOrNone !== undefined) showPictureIn(image, size, preview.pictureOrNone);
            showText(this.world, row.picture, pictureLabel(icon.picture));
            const color = entityManager.getComponent<UiColorField>(row.color, UiColorField);
            if (color !== undefined && color.value !== rgb) color.value = rgb;
            showDisabled(this.world, row.reset, !icons.isChanged(row.fileType));
        }
    }
}
