import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {particlesOf} from "../../../src/engine/particles";
import type {ParticleEffect} from "../../../src/engine/particles";
import type {Color} from "../../../src/engine/rendering";
import {RenderMesh} from "../../../src/engine/rendering/3d";
import {LocalPosition, LocalRotation, LocalScale} from "../../../src/engine/translation";
import {CHANNEL_MASK, GREEN_SHIFT, RED_SHIFT} from "../../../src/engine/rendering";
import {Bumper, CheckpointMarker, Gem, GoalPad, Marble, MarbleGhost, MarbleShadow, RaceGhost, TiltPivot} from "../../../demo/marble/scripts/components";

const WITH_HIDDEN = {includeDisabled: true, includeEntity: true} as const;
const LEVEL_ROTATION_W = 1;
const ROTATION_TOLERANCE = 1e-4;

export interface ShadowSample {
    readonly shown: boolean;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly radiusUnits: number;
    readonly color: Color;
    readonly level: boolean;
}

const NO_COLOR = Number.NaN as Color;

const NO_SHADOW: ShadowSample = {shown: false, x: Number.NaN, y: Number.NaN, z: Number.NaN, radiusUnits: Number.NaN, color: NO_COLOR, level: false};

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

export function brightnessOf(rgb: Color): number {
    return ((rgb >> RED_SHIFT) & CHANNEL_MASK) + ((rgb >> GREEN_SHIFT) & CHANNEL_MASK) + (rgb & CHANNEL_MASK);
}

const ONLY_LAYER = 0;

export function sparklesIn(burst: ParticleEffect | undefined): number {
    return burst!.layers[ONLY_LAYER].burst;
}

export function sparkleCount(world: DebugWorld): number {
    return particlesOf(world).aliveCount();
}

export function goalPadColor(world: DebugWorld): Color {
    let color = NO_COLOR;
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

export interface GhostSample {
    readonly shown: boolean;
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

const NO_GHOST: GhostSample = {shown: false, x: Number.NaN, y: Number.NaN, z: Number.NaN};

export function ghostOf(world: DebugWorld): GhostSample {
    let found = NO_GHOST;
    new EntityQuery(world, [MarbleGhost, LocalPosition]).stream({read: {position: LocalPosition}}, WITH_HIDDEN).consume(row => {
        found = {shown: world.entityManager.isEnabled(row.entity), x: row.position.x, y: row.position.y, z: row.position.z};
    });
    return found;
}

export function raceGhostOf(world: DebugWorld): GhostSample {
    let found = NO_GHOST;
    new EntityQuery(world, [RaceGhost, LocalPosition]).stream({read: {position: LocalPosition}}, WITH_HIDDEN).consume(row => {
        found = {shown: world.entityManager.isEnabled(row.entity), x: row.position.x, y: row.position.y, z: row.position.z};
    });
    return found;
}

export interface MarbleLookSample {
    readonly meshShown: boolean;
    readonly color: Color;
}

const NO_MARBLE_LOOK: MarbleLookSample = {meshShown: false, color: NO_COLOR};

export function marbleLookOf(world: DebugWorld): MarbleLookSample {
    let found = NO_MARBLE_LOOK;
    new EntityQuery(world, [Marble, RenderMesh]).stream({read: {mesh: RenderMesh}}).consume(row => {
        found = {meshShown: row.mesh.mesh !== undefined, color: row.mesh.color};
    });
    return found;
}

export function markerColorsOf(world: DebugWorld): Color[] {
    const colors: Color[] = [];
    new EntityQuery(world, [CheckpointMarker, RenderMesh]).stream({read: {mesh: RenderMesh}}).consume(row => {
        colors.push(row.mesh.color);
    });
    return colors;
}

export function gemCount(world: DebugWorld): number {
    let count = 0;
    new EntityQuery(world, [Gem]).stream({read: {gem: Gem}}, WITH_HIDDEN).consume(() => {
        count++;
    });
    return count;
}

export function bumperColorOf(world: DebugWorld, name: string): Color {
    let color = NO_COLOR;
    new EntityQuery(world, [Bumper, RenderMesh]).stream({read: {mesh: RenderMesh}}, WITH_HIDDEN).consume(row => {
        if (world.entityManager.nameOf(row.entity) === name) color = row.mesh.color;
    });
    return color;
}
