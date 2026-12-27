import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import type {Color} from "../../../src/engine/rendering";
import {RenderMesh} from "../../../src/engine/rendering/3d";
import {LocalPosition} from "../../../src/engine/translation";
import {ConveyorArrow, JumpLandingMark, JumpSpring} from "../../../demo/marble/scripts/pieceComponents";
import type {Waypoint} from "./driver";

const WITH_HIDDEN = {includeDisabled: true, includeEntity: true} as const;

export function landingMarkOf(world: DebugWorld): Waypoint | undefined {
    let found: Waypoint | undefined;
    new EntityQuery(world, [JumpLandingMark, LocalPosition]).stream({read: {position: LocalPosition}}, WITH_HIDDEN).consume(row => {
        if (world.entityManager.isEnabled(row.entity)) found = [row.position.x, row.position.z];
    });
    return found;
}

export function springColorsOf(world: DebugWorld): readonly Color[] {
    const colors: Color[] = [];
    new EntityQuery(world, [JumpSpring, RenderMesh]).stream({read: {mesh: RenderMesh}}).consume(row => void colors.push(row.mesh.color));
    return colors;
}

export function conveyorArrowPlaces(world: DebugWorld): readonly number[] {
    const places: number[] = [];
    new EntityQuery(world, [ConveyorArrow, LocalPosition]).stream({read: {position: LocalPosition}}).consume(row => void places.push(row.position.z));
    return places;
}
