import {NO_ROW_INDEX, UiList, UiListSelection, UiText} from "@jsengine/engine/ui";
import {GalleryList} from "./components";
import {galleryRowNumber} from "./galleryRowLabels";
import {GallerySystem} from "./gallerySystem";

const NO_ROW_TEXT = "none";
const STATUS_SEPARATOR = "  |  ";
const STATUS_COMPONENTS = {read: {gallery: GalleryList, list: UiList, selection: UiListSelection}};

function shownRow(index: number): string {
    return index === NO_ROW_INDEX ? NO_ROW_TEXT : galleryRowNumber(index);
}

export function galleryStatusLine(rowCount: number, selection: Readonly<Pick<UiListSelection, "selected" | "cursor" | "activated">>): string {
    return [`${selection.selected.length} of ${rowCount} selected`, `cursor ${shownRow(selection.cursor)}`, `last activated ${shownRow(selection.activated)}`].join(STATUS_SEPARATOR);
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
