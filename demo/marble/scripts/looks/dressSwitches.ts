import {WHITE_RGB} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {switchChannelOf} from "../gates";
import {FloorSwitch, LATCHING_SWITCH_MS, SwitchGate} from "../pieceComponents";
import {CountdownPart, FollowingPart, GateSlotPart, SwitchCapPart} from "./lookComponents";
import {PartAssembler} from "./partAssembler";
import type {Placement, Point} from "./partAssembler";
import {edgeBars, modulesAlong} from "./partLayouts";
import {raised, wearSized} from "./piece";
import type {Piece} from "./piece";
import {spawnVisual} from "./visuals";

const TWICE = 2;
const HALF_TURN_RAD = Math.PI;
const GATE = {postUnits: 0.09, slotSpreadUnits: 0.09, slotLiftUnits: 0.004, slotFaceUnits: 0.4};
const FLAT = 0.001;
const HOUSING_LIFT_UNITS = 0.01;
const BUTTON_ABOVE_FLOOR_UNITS = 0.06;
const COUNTDOWN_LIFT_UNITS = 0.03;

export function dressGate(piece: Piece): void {
    const {world, config, meshes, sized, entity, at, scale, turnRad} = piece, [halfX, halfY, halfZ] = scale;
    const gate = world.entityManager.getComponent<SwitchGate>(entity, SwitchGate)!, channel = switchChannelOf(config, gate.channel), cell = channel?.gateCell, name = `gate${gate.channel}`;
    const spanUnits = TWICE * (halfX - GATE.postUnits), cells = modulesAlong(spanUnits, channel?.gateCellUnits ?? spanUnits);
    const cellsAt = (y: number, height: number): Placement[] => Array.from({length: cells.count}, (_, index) => ({at: [index * cells.pitchUnits - spanUnits / TWICE, y, 0], stretch: [cells.pitchUnits, height, 1]}));
    const ends: readonly Placement[] = [{at: [halfX, 0, 0]}, {at: [-halfX, 0, 0], turnRad: HALF_TURN_RAD}], along: Point = [spanUnits, 1, 1];
    wearSized(piece, name, assembler => assembler.add(cell, ...cellsAt(0, 1)));
    spawnVisual(world, "gateFrame", {
        mesh: sized.of("gateFrame", scale, () => new PartAssembler().add(meshes.gatePost, ...ends).add(meshes.gateRail, {at: [0, 0, 0], stretch: along}, {at: [0, 0, 0], stretch: along, turnRad: HALF_TURN_RAD})),
        at, turnRad, part: new FollowingPart(entity),
    });
    const floorAt: Point = [at[0], gate.closedYUnits - halfY, at[2]];
    spawnVisual(world, "gateSill", {mesh: sized.of("gateSill", scale, () => new PartAssembler().add(meshes.trimBar, ...edgeBars(halfX, halfZ + GATE.slotSpreadUnits, 0, 0))), at: floorAt, turnRad});
    const slotMesh = sized.of(`slot ${name}`, scale, () => new PartAssembler().add(cell, ...cellsAt(-GATE.slotFaceUnits * FLAT, FLAT)));
    spawnVisual(world, "gateSlot", {mesh: undefined, at: raised(floorAt, GATE.slotLiftUnits), turnRad, color: channel?.color, part: new GateSlotPart(entity, slotMesh)});
}

export function dressSwitchHousing(piece: Piece): void {
    piece.mesh.color = WHITE_RGB;
    wearSized(piece, "switchHousing", assembler => assembler.add(piece.meshes.switchHousing, {at: [0, -HOUSING_LIFT_UNITS, 0]}));
}

export function dressSwitchButton({world, config, meshes, mesh, entity, at}: Piece): void {
    const parent = world.entityManager.getComponent<Parent>(entity, Parent)!.entity, floorSwitch = world.entityManager.getComponent<FloorSwitch>(parent, FloorSwitch);
    if (floorSwitch === undefined) return;
    const channel = switchChannelOf(config, floorSwitch.channel);
    mesh.mesh = channel?.symbolMesh;
    const floorYUnits = at[1] - BUTTON_ABOVE_FLOOR_UNITS;
    spawnVisual(world, "switchCap", {mesh: meshes.switchCap, at, part: new SwitchCapPart(entity, parent, floorYUnits)});
    if (floorSwitch.openMs > LATCHING_SWITCH_MS) spawnVisual(world, "switchCountdown", {mesh: undefined, at: [at[0], floorYUnits + COUNTDOWN_LIFT_UNITS, at[2]], color: channel?.color, part: new CountdownPart(parent)});
}
