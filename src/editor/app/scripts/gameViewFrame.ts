import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup, SCREEN_UNIT_HEIGHT_PER_WIDTH} from "@jsengine/engine/rendering";
import {Parent, TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiRect, UiSize} from "@jsengine/engine/ui";
import {evenlyCentredInWholeUnits, fittedAspectRectInUnits} from "../../model/storedGameViewAspect";
import {EditorAppGameView} from "./components";
import type {EditorAppLookKind} from "./editorAppLook";
import {editorAppLookKindOf} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";

const FILL_EXTENT = 1;
const CELL_GRID_LOOK: EditorAppLookKind = "cells";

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
        const onCellGrid = editorAppLookKindOf(this.world) === CELL_GRID_LOOK;
        const entityManager = this.entityManager;
        this._views.stream(VIEW_COMPONENTS).consume(({parent, size}) => {
            const area = widthToHeight === undefined ? undefined : entityManager.getComponent<UiRect>(parent.entity, UiRect);
            if (widthToHeight === undefined || area === undefined) return showsFilling(size) ? undefined : Unchanged;
            const fitted = fittedAspectRectInUnits(area.width, area.height, widthToHeight, SCREEN_UNIT_HEIGHT_PER_WIDTH);
            const frame = onCellGrid ? evenlyCentredInWholeUnits(area.width, area.height, fitted) : fitted;
            return showsFixed(size, frame.width, frame.height) ? undefined : Unchanged;
        });
    }
}
