import {NULL_ENTITY, Unchanged} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {GallerySystem} from "./gallerySystem";
import {Input} from "@jsengine/engine/input";
import {KEYBOARD_FOCUS, NO_ROW_INDEX, NOT_IN_TREE, UiFocus, UiList, UiListLabels, UiListRow, UiListSelection, UiText, UiTreeIndex} from "@jsengine/engine/ui";
import type {UiListLabelProvider} from "@jsengine/engine/ui";
import {GalleryList} from "./components";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const ROW_NUMBER_DIGITS = 4;
const ROW_NUMBER_PADDING = "0";
const ROW_WORDS = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel", "india", "juliett"];
const NO_ROW_TEXT = "none";
const STATUS_SEPARATOR = "  |  ";
const ROW_LABEL_COMPONENTS = {read: {row: UiListRow}, write: {text: UiText}};
const STATUS_COMPONENTS = {read: {gallery: GalleryList, list: UiList, selection: UiListSelection}};
const GALLERY_LISTS = {read: {gallery: GalleryList}};
const WITH_ENTITY = {includeEntity: true as const};
const FILLED_TEXT = [UiText];

export function galleryRowNumber(index: number): string {
    return `Row ${String(index).padStart(ROW_NUMBER_DIGITS, ROW_NUMBER_PADDING)}`;
}

export function galleryRowLabel(index: number): string {
    return `${galleryRowNumber(index)}  ${ROW_WORDS[index % ROW_WORDS.length]}`;
}

function shownRow(index: number): string {
    return index === NO_ROW_INDEX ? NO_ROW_TEXT : galleryRowNumber(index);
}

export function galleryStatusLine(rowCount: number, selection: Readonly<Pick<UiListSelection, "selected" | "cursor" | "activated">>): string {
    return [`${selection.selected.length} of ${rowCount} selected`, `cursor ${shownRow(selection.cursor)}`, `last activated ${shownRow(selection.activated)}`].join(STATUS_SEPARATOR);
}

class GalleryRowLabels implements UiListLabelProvider {
    public constructor(private readonly _world: World) {
    }

    public labelsRowsOf(list: Entity): boolean {
        const entityManager = this._world.entityManager;
        return entityManager.exists(list) && entityManager.hasComponent(list, GalleryList);
    }

    public labelOf(_list: Entity, index: number): string {
        return galleryRowLabel(index);
    }
}

export class GalleryRowLabelSystem extends GallerySystem {
    private readonly _rows = this.createEntityQuery([UiListRow, UiText]);
    private readonly _changedRows = {filterLastUpdated: 0, filterBlackList: FILLED_TEXT};
    private _labels!: GalleryRowLabels;

    protected onCreate(): void {
        this.requireAnyForUpdate(this._rows);
        this._labels = new GalleryRowLabels(this.world);
        this.world.resources.getOrCreate(UiListLabels).add(this._labels);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiListLabels)?.remove(this._labels);
    }

    onUpdate(): void {
        this._changedRows.filterLastUpdated = this.lastUpdateStamp;
        this._rows.stream(ROW_LABEL_COMPONENTS, this._changedRows).consume(({row, text}) => {
            if (row.index === NO_ROW_INDEX || !this._labels.labelsRowsOf(row.list)) return Unchanged;
            const label = galleryRowLabel(row.index);
            if (text.text === label) return Unchanged;
            text.text = label;
            return undefined;
        });
    }
}

export class GalleryStatusSystem extends GallerySystem {
    private readonly _lists = this.createEntityQuery([GalleryList, UiList, UiListSelection]);
    private readonly _changedLists = {filterLastUpdated: 0, structuralFilter: "additions" as const};

    protected onCreate(): void {
        this.requireAnyForUpdate(this._lists);
    }

    onUpdate(): void {
        this._changedLists.filterLastUpdated = this.lastUpdateStamp;
        this._lists.stream(STATUS_COMPONENTS, this._changedLists).consume(({gallery, list, selection}) => {
            const status = this.entityManager.getComponent<UiText>(gallery.status, UiText);
            if (status === undefined) return;
            const line = galleryStatusLine(list.rowCount, selection);
            if (status.text !== line) status.text = line;
        });
    }
}

export class GalleryControlSystem extends GallerySystem {
    private readonly _lists = this.createEntityQuery([GalleryList]);
    private _actions!: ProjectInputActions;
    private _listFocused = false;

    protected onCreate(): void {
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (this.world.resources.getOrCreate(Input).actionPressed(this._actions.quit)) {
            this.world.requestQuit();
            return;
        }
        if (!this._listFocused) this.focusFirstList();
    }

    private focusFirstList(): void {
        const tree = this.world.resources.tryGet(UiTreeIndex);
        if (tree === undefined) return;
        let first: Entity = NULL_ENTITY;
        this._lists.stream(GALLERY_LISTS, WITH_ENTITY).consume(({entity}) => {
            if (first === NULL_ENTITY && tree.indexOf(entity) !== NOT_IN_TREE) first = entity;
        });
        if (first === NULL_ENTITY) return;
        this.world.resources.getOrCreate(UiFocus).focus(first, KEYBOARD_FOCUS);
        this._listFocused = true;
    }
}
