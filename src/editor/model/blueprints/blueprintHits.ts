import {polylineDistance, rectContains, rectsIntersect, scaledDistance} from "./blueprintGeometry";
import type {BlueprintCanvasScale, BlueprintPoint, BlueprintRect} from "./blueprintGeometry";
import type {BlueprintGraphLayout, BlueprintNodeLayout, BlueprintPinLayout, BlueprintWire} from "./blueprintLayout";
import {WIRE_DRAW_SAMPLES, wirePoints} from "./blueprintWires";

export interface BlueprintHitReach {
    readonly pin: number;
    readonly wire: number;
}

export type BlueprintHit =
    | {readonly kind: "pin", readonly node: BlueprintNodeLayout, readonly pin: BlueprintPinLayout}
    | {readonly kind: "node", readonly node: BlueprintNodeLayout}
    | {readonly kind: "wire", readonly wire: BlueprintWire}
    | {readonly kind: "empty"};

const EMPTY_HIT: BlueprintHit = {kind: "empty"};

export function pinAt(layout: BlueprintGraphLayout, point: BlueprintPoint, scale: BlueprintCanvasScale, reach: number): BlueprintHit | undefined {
    let nearest: BlueprintHit | undefined;
    let nearestDistance = reach;
    for (const node of layout.nodes) {
        for (const pin of node.pins) {
            const distance = scaledDistance(scale, pin.anchor, point);
            if (distance > nearestDistance) continue;
            nearest = {kind: "pin", node, pin};
            nearestDistance = distance;
        }
    }
    return nearest;
}

export function nodeAt(layout: BlueprintGraphLayout, point: BlueprintPoint): BlueprintNodeLayout | undefined {
    for (let index = layout.nodes.length - 1; index >= 0; index--) {
        const node = layout.nodes[index];
        if (rectContains(node.rect, point)) return node;
    }
    return undefined;
}

export function wireAt(layout: BlueprintGraphLayout, point: BlueprintPoint, scale: BlueprintCanvasScale, reach: number): BlueprintWire | undefined {
    let nearest: BlueprintWire | undefined;
    let nearestDistance = reach;
    for (const wire of layout.wires) {
        const distance = polylineDistance(scale, point, wirePoints(wire.from, wire.to, WIRE_DRAW_SAMPLES));
        if (distance > nearestDistance) continue;
        nearest = wire;
        nearestDistance = distance;
    }
    return nearest;
}

export function hitAt(layout: BlueprintGraphLayout, point: BlueprintPoint, scale: BlueprintCanvasScale, reach: BlueprintHitReach): BlueprintHit {
    const pin = pinAt(layout, point, scale, reach.pin);
    if (pin !== undefined) return pin;
    const node = nodeAt(layout, point);
    if (node !== undefined) return {kind: "node", node};
    const wire = wireAt(layout, point, scale, reach.wire);
    return wire === undefined ? EMPTY_HIT : {kind: "wire", wire};
}

export function nodesInRect(layout: BlueprintGraphLayout, rect: BlueprintRect): readonly string[] {
    return layout.nodes.filter(node => rectsIntersect(node.rect, rect)).map(node => node.id);
}
