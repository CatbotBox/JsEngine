import type {PointerPosition} from "../../engine/input/inputEvent";
import type {UiScreenRect} from "../../engine/ui/node/uiHost";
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
    readonly covered: readonly ScreenBox[];
    readonly columns: number;
    readonly rows: number;
}

export const NOTHING_COVERED: readonly ScreenBox[] = [];

const NO_SCREEN_UNITS = 0;

function screenUnitsAcross(deviceUnits: number, deviceUnitsPerScreenUnitOrNone: number | undefined): number {
    return deviceUnitsPerScreenUnitOrNone === undefined ? NO_SCREEN_UNITS : deviceUnits / deviceUnitsPerScreenUnitOrNone;
}

function along(offset: number, extent: number, screenUnits: number): number {
    return extent > 0 ? offset * screenUnits / extent : NO_SCREEN_UNITS;
}

export function projectViewArea(box: ScreenBox, visible: ScreenBox, surface: ProjectWorldSurface, screenUnitOrNone: ProjectScreenUnit | undefined, covered: readonly ScreenBox[] = NOTHING_COVERED): ProjectViewArea {
    const widthDeviceUnits = surface.kind === "cells" ? surface.columns : surface.widthPx;
    const heightDeviceUnits = surface.kind === "cells" ? surface.rows : surface.heightPx;
    return {
        left: box.left,
        top: box.top,
        width: box.right - box.left,
        height: box.bottom - box.top,
        visible,
        covered,
        columns: screenUnitsAcross(widthDeviceUnits, screenUnitOrNone?.x),
        rows: screenUnitsAcross(heightDeviceUnits, screenUnitOrNone?.y),
    };
}

function boxContains(box: ScreenBox, x: number, y: number): boolean {
    return x >= box.left && x < box.right && y >= box.top && y < box.bottom;
}

export function viewContainsPointer(area: ProjectViewArea, x: number, y: number): boolean {
    return boxContains(area.visible, x, y) && !area.covered.some(box => boxContains(box, x, y));
}

export function projectPointerPosition(area: ProjectViewArea, x: number, y: number): PointerPosition {
    return {x: along(x - area.left, area.width, area.columns), y: along(y - area.top, area.height, area.rows)};
}

export function appScreenRectOf(area: ProjectViewArea, projectRect: UiScreenRect): UiScreenRect | undefined {
    if (area.columns <= NO_SCREEN_UNITS || area.rows <= NO_SCREEN_UNITS) return undefined;
    const unitWidth = area.width / area.columns, unitHeight = area.height / area.rows;
    return {
        x: area.left + projectRect.x * unitWidth,
        y: area.top + projectRect.y * unitHeight,
        width: projectRect.width * unitWidth,
        height: projectRect.height * unitHeight,
    };
}
