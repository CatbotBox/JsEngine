import type {BlueprintNodePosition} from "../../../engine/blueprints/blueprintDocument";
import type {PointerButton} from "../../../engine/input/pointerButton";
import type {BlueprintPoint} from "./blueprintGeometry";
import type {BlueprintPinEnd} from "./blueprintGraphJson";
import type {BlueprintHit} from "./blueprintHits";
import {pinLayoutOf} from "./blueprintLayout";
import type {BlueprintGraphLayout} from "./blueprintLayout";
import type {BlueprintPinTarget} from "./blueprintPinRules";
import {nodeSelection} from "./blueprintSelection";
import type {BlueprintSelection} from "./blueprintSelection";
import type {BlueprintNodeFieldTarget} from "./blueprintSettingPicks";

export type BlueprintClickMode = "replace" | "extend";

export type BlueprintGesture =
    | {readonly kind: "press", readonly start: BlueprintPoint, readonly hit: BlueprintHit, readonly mode: BlueprintClickMode, readonly wasSelected: boolean, readonly field: BlueprintNodeFieldTarget | undefined}
    | {readonly kind: "pinPress", readonly start: BlueprintPoint, readonly target: BlueprintPinTarget}
    | {readonly kind: "move", readonly grab: BlueprintPoint, readonly positions: ReadonlyMap<string, BlueprintNodePosition>, readonly key: string}
    | {readonly kind: "marquee", readonly corner: BlueprintPoint, readonly mode: BlueprintClickMode, readonly base: BlueprintSelection}
    | {readonly kind: "pan", readonly start: BlueprintPoint, readonly button: PointerButton, last: BlueprintPoint, moved: boolean}
    | {readonly kind: "wire", readonly from: BlueprintPinTarget, readonly key: string | undefined};

export function beyondSlop(start: BlueprintPoint, point: BlueprintPoint, slop: number): boolean {
    return Math.hypot(point.x - start.x, point.y - start.y) >= slop;
}

export function startPositions(layout: BlueprintGraphLayout, ids: readonly string[]): ReadonlyMap<string, BlueprintNodePosition> {
    const positions = new Map<string, BlueprintNodePosition>();
    for (const id of ids) {
        const node = layout.byId.get(id);
        if (node !== undefined) positions.set(id, [node.rect.x, node.rect.y]);
    }
    return positions;
}

export function movedPositions(positions: ReadonlyMap<string, BlueprintNodePosition>, dx: number, dy: number): ReadonlyMap<string, BlueprintNodePosition> {
    return new Map([...positions].map(([id, [x, y]]): [string, BlueprintNodePosition] => [id, [Math.round(x + dx), Math.round(y + dy)]]));
}

export function marqueeSelection(base: BlueprintSelection, mode: BlueprintClickMode, hits: readonly string[]): BlueprintSelection {
    return mode === "extend" ? nodeSelection([...base.nodes, ...hits]) : nodeSelection(hits);
}

export function pinTargetOf(layout: BlueprintGraphLayout, end: BlueprintPinEnd, direction: "in" | "out"): BlueprintPinTarget | undefined {
    const placed = pinLayoutOf(layout.byId.get(end.nodeId), end.pin, direction);
    return placed === undefined ? undefined : {end: placed.end, pin: placed.pin};
}
