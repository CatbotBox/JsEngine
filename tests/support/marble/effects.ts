import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {RenderMesh} from "../../../src/engine/rendering/3d";
import {LocalPosition, LocalRotation, LocalScale} from "../../../src/engine/translation";
import {CHANNEL_MASK, GREEN_SHIFT, RED_SHIFT} from "../../../src/engine/rendering";
import {GoalPad, MarbleShadow, Sparkle, TiltPivot} from "../../../demo/marble/scripts/components";

const WITH_HIDDEN = {includeDisabled: true, includeEntity: true} as const;
const LEVEL_ROTATION_W = 1;
const ROTATION_TOLERANCE = 1e-4;

export interface ShadowSample {
    readonly shown: boolean;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly radiusUnits: number;
    readonly color: number;
    readonly level: boolean;
}

const NO_SHADOW: ShadowSample = {shown: false, x: Number.NaN, y: Number.NaN, z: Number.NaN, radiusUnits: Number.NaN, color: Number.NaN, level: false};

export function shadowOf(world: DebugWorld): ShadowSample {
    let found = NO_SHADOW;
    new EntityQuery(world, [MarbleShadow, LocalPosition, LocalRotation, LocalScale, RenderMesh])
        .stream({read: {position: LocalPosition, rotation: LocalRotation, scale: LocalScale, mesh: RenderMesh}}, WITH_HIDDEN)
        .consume(row => {
            found = {
                shown: world.entityManager.isEnabled(row.entity),
                x: row.position.x,
                y: row.position.y,
                z: row.position.z,
                radiusUnits: row.scale.x,
                color: row.mesh.color,
                level: Math.abs(row.rotation.w - LEVEL_ROTATION_W) < ROTATION_TOLERANCE,
            };
        });
    return found;
}

export function shadowCount(world: DebugWorld): number {
    let count = 0;
    new EntityQuery(world, [MarbleShadow]).stream({read: {shadow: MarbleShadow}}, WITH_HIDDEN).consume(() => {
        count++;
    });
    return count;
}

export function brightnessOf(rgb: number): number {
    return ((rgb >> RED_SHIFT) & CHANNEL_MASK) + ((rgb >> GREEN_SHIFT) & CHANNEL_MASK) + (rgb & CHANNEL_MASK);
}

export function sparkleCount(world: DebugWorld): number {
    let count = 0;
    new EntityQuery(world, [Sparkle]).stream({read: {sparkle: Sparkle}}, WITH_HIDDEN).consume(() => {
        count++;
    });
    return count;
}

export function goalPadColor(world: DebugWorld): number {
    let color = Number.NaN;
    new EntityQuery(world, [GoalPad, RenderMesh]).stream({read: {mesh: RenderMesh}}).consume(row => {
        color = row.mesh.color;
    });
    return color;
}

export function pivotRotation(world: DebugWorld): readonly number[] {
    let rotation: readonly number[] = [];
    new EntityQuery(world, [TiltPivot, LocalRotation]).stream({read: {rotation: LocalRotation}}).consume(row => {
        rotation = [row.rotation.x, row.rotation.y, row.rotation.z, row.rotation.w];
    });
    return rotation;
}
