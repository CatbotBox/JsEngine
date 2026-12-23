import {Unchanged} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor, World} from "@jsengine/engine/core";
import {NO_ROW_INDEX, UiListLabels, UiListRow, UiText} from "@jsengine/engine/ui";
import type {UiListLabelProvider} from "@jsengine/engine/ui";
import {GalleryGrid, GalleryList} from "./components";
import {GalleryConsoleSystem} from "./galleryConsole";
import {GallerySystem} from "./gallerySystem";

const ROW_NUMBER_DIGITS = 4;
const ROW_NUMBER_PADDING = "0";
const ROW_WORDS = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel", "india", "juliett"];
const ROW_LABEL_COMPONENTS = {read: {row: UiListRow}, write: {text: UiText}};
const FILLED_TEXT = [UiText];

export function galleryRowNumber(index: number): string {
    return `Row ${String(index).padStart(ROW_NUMBER_DIGITS, ROW_NUMBER_PADDING)}`;
}

export function galleryRowLabel(index: number): string {
    return `${galleryRowNumber(index)}  ${ROW_WORDS[index % ROW_WORDS.length]}`;
}

export function galleryCellLabel(index: number): string {
    return String(index).padStart(ROW_NUMBER_DIGITS, ROW_NUMBER_PADDING);
}

class GalleryRowLabels implements UiListLabelProvider {
    public constructor(private readonly _world: World) {
    }

    public labelsRowsOf(list: Entity): boolean {
        const entityManager = this._world.entityManager;
        return entityManager.exists(list) && entityManager.hasComponent(list, GalleryList);
    }

    public labelOf(list: Entity, index: number): string {
        return this._world.entityManager.hasComponent(list, GalleryGrid) ? galleryCellLabel(index) : galleryRowLabel(index);
    }
}

export class GalleryRowLabelSystem extends GallerySystem {
    private readonly _rows = this.createEntityQuery([UiListRow, UiText]);
    private readonly _changedRows = {filterLastUpdated: 0, filterBlackList: FILLED_TEXT};
    private _labels!: GalleryRowLabels;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), GalleryConsoleSystem];
    }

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
            const label = this._labels.labelOf(row.list, row.index);
            if (text.text === label) return Unchanged;
            text.text = label;
            return undefined;
        });
    }
}
