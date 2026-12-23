import {EntityQuery} from "../../../src/engine/core";
import type {Component, ComponentCtor, DebugWorld} from "../../../src/engine/core";
import {RenderMesh} from "../../../src/engine/rendering/3d";
import type {Mesh} from "../../../src/engine/rendering/3d";
import {BoostPad, Bumper, Gem, GoalPad, MovingPlatform} from "../../../demo/marble/scripts/components";
import {FloorSwitch, SweeperArm, SwitchGate} from "../../../demo/marble/scripts/pieceComponents";
import {BumperCapPart, ChevronPart, FlagPart, GateSlotPart, HaloPart, JewelPart, LampPart, Ripple, SweepArcPart, SwitchCapPart} from "../../../demo/marble/scripts/looks/lookComponents";
import {CHEVRON_COUNT} from "../../../demo/marble/scripts/looks/dressPads";

const WITH_HIDDEN = {includeDisabled: true} as const;
const ONE_EACH = 1;

export interface PartTally {
    readonly part: string;
    readonly found: number;
    readonly wanted: number;
}

const PARTS: readonly (readonly [part: ComponentCtor<Component>, piece: ComponentCtor<Component>, perPiece: number])[] = [
    [BumperCapPart, Bumper, ONE_EACH], [JewelPart, Gem, ONE_EACH], [HaloPart, Gem, ONE_EACH], [ChevronPart, BoostPad, CHEVRON_COUNT], [FlagPart, GoalPad, ONE_EACH],
    [GateSlotPart, SwitchGate, ONE_EACH], [SwitchCapPart, FloorSwitch, ONE_EACH], [LampPart, SweeperArm, ONE_EACH], [SweepArcPart, SweeperArm, ONE_EACH],
];

export function countOf(world: DebugWorld, kind: ComponentCtor<Component>): number {
    let count = 0;
    new EntityQuery(world, [kind]).stream({read: {kind}}, WITH_HIDDEN).consume(() => {
        count++;
    });
    return count;
}

export function partTallies(world: DebugWorld): readonly PartTally[] {
    return PARTS.map(([part, piece, perPiece]) => ({part: part.name, found: countOf(world, part), wanted: perPiece * countOf(world, piece)}));
}

export function ripplesShown(world: DebugWorld): number {
    return countOf(world, Ripple);
}

function meshesOf(world: DebugWorld, kind: ComponentCtor<Component>): readonly (Mesh | undefined)[] {
    const meshes: (Mesh | undefined)[] = [];
    new EntityQuery(world, [kind, RenderMesh]).stream({read: {mesh: RenderMesh}}).consume(({mesh}) => void meshes.push(mesh.mesh as Mesh | undefined));
    return meshes;
}

export function flagMesh(world: DebugWorld): Mesh | undefined {
    return meshesOf(world, FlagPart)[0];
}

export function platformTriangles(world: DebugWorld): number {
    return meshesOf(world, MovingPlatform)[0]?.triangleCount ?? 0;
}
