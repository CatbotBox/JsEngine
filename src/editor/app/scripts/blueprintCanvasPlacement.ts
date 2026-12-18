import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {UiScaleSnapping} from "@jsengine/engine/ui";
import type {BlueprintPoint, BlueprintSize} from "../../model/blueprints";
import type {ScreenBox} from "../../model/projectViewPointer";

const UNSCALED = 1;
const NO_SIZE: BlueprintSize = {width: 0, height: 0};

export class BlueprintCanvasPlacement {
    public canvas: Entity = NULL_ENTITY;
    public box: ScreenBox | undefined;
    public rootScale = UNSCALED;
    public snappingOrNone: UiScaleSnapping | undefined;

    public get size(): BlueprintSize {
        const box = this.box;
        return box === undefined ? NO_SIZE : {width: (box.right - box.left) / this.rootScale, height: (box.bottom - box.top) / this.rootScale};
    }

    public place(canvas: Entity, box: ScreenBox | undefined, rootScale: number): void {
        this.canvas = canvas;
        this.box = box;
        this.rootScale = rootScale;
    }

    public localPoint(x: number, y: number): BlueprintPoint | undefined {
        const box = this.box;
        return box === undefined ? undefined : {x: (x - box.left) / this.rootScale, y: (y - box.top) / this.rootScale};
    }

    public localPointOfUi(x: number, y: number): BlueprintPoint | undefined {
        return this.localPoint(x * this.rootScale, y * this.rootScale);
    }

    public contains(x: number, y: number): boolean {
        const box = this.box;
        return box !== undefined && x >= box.left && x < box.right && y >= box.top && y < box.bottom;
    }

    public contentZoomOf(layerScale: number): number {
        const snapping = this.snappingOrNone, scale = this.rootScale;
        return snapping === undefined ? layerScale : snapping.effectiveScale(scale * layerScale) / scale;
    }

    public forget(): void {
        this.place(NULL_ENTITY, undefined, UNSCALED);
    }
}
