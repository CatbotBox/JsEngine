import type {PointerPosition} from "../../engine/input/inputEvent";
import type {ProjectScreenUnit, ProjectWorldSurface} from "./projectWorldFrames";

export interface ScreenBox {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

export interface ProjectViewArea {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
    readonly visible: ScreenBox;
    readonly columns: number;
    readonly rows: number;
}

const NO_SCREEN_UNITS = 0;

function screenUnitsAcross(deviceUnits: number, deviceUnitsPerScreenUnitOrNone: number | undefined): number {
    return deviceUnitsPerScreenUnitOrNone === undefined ? NO_SCREEN_UNITS : deviceUnits / deviceUnitsPerScreenUnitOrNone;
}

function along(offset: number, extent: number, screenUnits: number): number {
    return extent > 0 ? offset * screenUnits / extent : NO_SCREEN_UNITS;
}

export function projectViewArea(box: ScreenBox, visible: ScreenBox, surface: ProjectWorldSurface, screenUnitOrNone: ProjectScreenUnit | undefined): ProjectViewArea {
    const widthDeviceUnits = surface.kind === "cells" ? surface.columns : surface.widthPx;
    const heightDeviceUnits = surface.kind === "cells" ? surface.rows : surface.heightPx;
    return {
        left: box.left,
        top: box.top,
        width: box.right - box.left,
        height: box.bottom - box.top,
        visible,
        columns: screenUnitsAcross(widthDeviceUnits, screenUnitOrNone?.x),
        rows: screenUnitsAcross(heightDeviceUnits, screenUnitOrNone?.y),
    };
}

export function viewContainsPointer(area: ProjectViewArea, x: number, y: number): boolean {
    const visible = area.visible;
    return x >= visible.left && x < visible.right && y >= visible.top && y < visible.bottom;
}

export function projectPointerPosition(area: ProjectViewArea, x: number, y: number): PointerPosition {
    return {x: along(x - area.left, area.width, area.columns), y: along(y - area.top, area.height, area.rows)};
}
