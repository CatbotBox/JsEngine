import type {Entity, World} from "../../core";
import {HALF} from "../../math/units";
import {devicePosition} from "./uiPointerNodes";
import type {UiContentBox} from "../node/uiContentBox";
import {UiScaleSnapping} from "../node/uiScaleSnapping";
import {snappedUiEdge} from "../node/uiSnapping";
import {NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";

export interface UiPointerPlace {
    readonly x: number;
    readonly y: number;
}

const DEFAULT_SCALE = 1;

function scaleOf(world: World, entity: Entity): number {
    const tree = world.resources.tryGet(UiTreeIndex);
    const node = tree?.indexOf(entity) ?? NOT_IN_TREE;
    return node === NOT_IN_TREE ? DEFAULT_SCALE : tree!.scaleOf(node);
}

function deviceUnitsPastEdge(edgeUnits: number, pointer: number, deviceUnitsPerUiUnit: number): number {
    return devicePosition(pointer, deviceUnitsPerUiUnit) - snappedUiEdge(edgeUnits, deviceUnitsPerUiUnit);
}

export function pointerUnitsFrom(world: World, entity: Entity, leftUnits: number, pointerX: number): number {
    const unitX = world.resources.getOrCreate(UiScaleSnapping).deviceUnitsPerUiUnitX(scaleOf(world, entity));
    return deviceUnitsPastEdge(leftUnits, pointerX, unitX) / unitX;
}

export function pointerRowsFrom(world: World, entity: Entity, topUnits: number, pointerY: number): number {
    const unitY = world.resources.getOrCreate(UiScaleSnapping).deviceUnitsPerUiUnitY(scaleOf(world, entity));
    return deviceUnitsPastEdge(topUnits, pointerY, unitY) / unitY;
}

export function pointerPlaceIn(world: World, entity: Entity, content: Readonly<UiContentBox>, pointerX: number, pointerY: number): UiPointerPlace {
    const snapping = world.resources.getOrCreate(UiScaleSnapping), scale = scaleOf(world, entity);
    const unitX = snapping.deviceUnitsPerUiUnitX(scale), unitY = snapping.deviceUnitsPerUiUnitY(scale);
    return {
        x: (deviceUnitsPastEdge(content.left, pointerX, unitX) + HALF) / unitX,
        y: (deviceUnitsPastEdge(content.top, pointerY, unitY) + HALF) / unitY,
    };
}
