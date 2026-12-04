import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {Parent, TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiRect, UiSize} from "@jsengine/engine/ui";
import {centredAspectRectInUnits} from "../../model/storedGameViewAspect";
import {EditorAppGameView} from "./components";
import type {EditorAppLookKind} from "./editorAppLook";
import {editorAppLookKindOf} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";

const TERMINAL_CELL_HEIGHT_PER_WIDTH = 2;
const SQUARE_UNITS = 1;
const FILL_EXTENT = 1;

export const UNIT_HEIGHT_PER_WIDTH: Readonly<Record<EditorAppLookKind, number>> = {cells: TERMINAL_CELL_HEIGHT_PER_WIDTH, window: SQUARE_UNITS};

const VIEW_COMPONENTS = {read: {parent: Parent}, write: {size: UiSize}};

function showsFilling(size: UiSize): boolean {
    if (size.widthMode === "fill" && size.heightMode === "fill" && size.width === FILL_EXTENT && size.height === FILL_EXTENT) return false;
    size.widthMode = size.heightMode = "fill";
    size.width = size.height = FILL_EXTENT;
    return true;
}

function showsFixed(size: UiSize, width: number, height: number): boolean {
    if (size.widthMode === "fixed" && size.heightMode === "fixed" && size.width === width && size.height === height) return false;
    size.widthMode = size.heightMode = "fixed";
    size.width = width;
    size.height = height;
    return true;
}

export class EditorAppGameViewFrameSystem extends System {
    private readonly _views = this.createEntityQuery([EditorAppGameView, Parent, UiSize]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._views);
    }

    onUpdate(): void {
        const widthToHeight = this.world.resources.getOrCreate(EditorAppProject).gameViewAspect.chosen.widthToHeight;
        const unitHeightPerWidth = UNIT_HEIGHT_PER_WIDTH[editorAppLookKindOf(this.world)];
        const entityManager = this.entityManager;
        this._views.stream(VIEW_COMPONENTS).consume(({parent, size}) => {
            const area = widthToHeight === undefined ? undefined : entityManager.getComponent<UiRect>(parent.entity, UiRect);
            if (widthToHeight === undefined || area === undefined) return showsFilling(size) ? undefined : Unchanged;
            const frame = centredAspectRectInUnits(area.width, area.height, widthToHeight, unitHeightPerWidth);
            return showsFixed(size, frame.width, frame.height) ? undefined : Unchanged;
        });
    }
}
