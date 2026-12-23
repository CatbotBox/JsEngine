import {WHITE_RGB} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {StartPad} from "../components";
import {BellowsPart, ChevronPart, FlagPart} from "./lookComponents";
import type {Placement, Point} from "./partAssembler";
import {framed, modulesAlong} from "./partLayouts";
import {ahead, raised, wearSized} from "./piece";
import type {Piece} from "./piece";
import {CASTS_SHADOWS, spawnVisual} from "./visuals";

export const CHEVRON_COUNT = 4;
const CHEVRONS = {spanUnits: 1.62, liftUnits: 0.012};
const HALF = 0.5;
const PLATE_LIFT_UNITS = 0.002;
const MARK_LIFT_UNITS = 0.003;
const FRAME_INSET_UNITS = 0.09;
const EMBLEM_MARGIN_UNITS = 0.12;
const CHECK_UNITS = 0.26;
const EVEN = 2;
const FLAG_INSET_UNITS = 0.13;

export function dressBoostPad({world, meshes, mesh, at, turnRad}: Piece): void {
    mesh.mesh = meshes.boostPlate;
    mesh.color = WHITE_RGB;
    const step = CHEVRONS.spanUnits / CHEVRON_COUNT;
    for (let slot = 0; slot < CHEVRON_COUNT; slot++) {
        const forwardUnits = (slot + HALF) * step - CHEVRONS.spanUnits * HALF;
        spawnVisual(world, "boostChevron", {mesh: meshes.chevron, at: raised(ahead(at, turnRad, forwardUnits), CHEVRONS.liftUnits), turnRad, part: new ChevronPart(slot)});
    }
}

function spawnFrame({world, meshes, sized, at, scale, turnRad}: Piece, color: number): void {
    const [halfX, , halfZ] = scale, size: Point = [halfX, 1, halfZ];
    spawnVisual(world, "padFrame", {mesh: sized.of("frame", size, () => framed(meshes, halfX, halfZ)), at, turnRad, color});
}

export function dressMarker(piece: Piece): void {
    const {meshes, scale, world, entity, looks} = piece, parent = world.entityManager.getComponent<Parent>(entity, Parent)?.entity;
    const starts = parent !== undefined && world.entityManager.hasComponent(parent, StartPad), [halfX, , halfZ] = scale;
    const reachX = halfX - EMBLEM_MARGIN_UNITS, reachZ = halfZ - EMBLEM_MARGIN_UNITS, round = Math.min(reachX, reachZ);
    wearSized(piece, starts ? "start" : "checkpoint", assembler => assembler
        .add(meshes.padPlate, {at: [0, PLATE_LIFT_UNITS, 0], stretch: [halfX - FRAME_INSET_UNITS * HALF, 1, halfZ - FRAME_INSET_UNITS * HALF]})
        .add(starts ? meshes.startEmblem : undefined, {at: [0, MARK_LIFT_UNITS, 0], stretch: [round, 1, round]})
        .add(starts ? undefined : meshes.checkpointEmblem, {at: [0, MARK_LIFT_UNITS, 0], stretch: [reachX, 1, reachZ]}));
    spawnFrame(piece, looks.padFrameColor);
}

function checksOf(halfX: number, halfZ: number, odd: number): readonly Placement[] {
    const columns = modulesAlong(EVEN * halfX, CHECK_UNITS), rows = modulesAlong(EVEN * halfZ, CHECK_UNITS), placements: Placement[] = [];
    for (let column = 0; column < columns.count; column++) {
        for (let row = 0; row < rows.count; row++) {
            if ((column + row) % EVEN !== odd) continue;
            placements.push({at: [(column + HALF) * columns.pitchUnits - halfX, PLATE_LIFT_UNITS, (row + HALF) * rows.pitchUnits - halfZ], stretch: [columns.pitchUnits, 1, rows.pitchUnits]});
        }
    }
    return placements;
}

export function dressGoal(piece: Piece): void {
    const {world, meshes, looks, at, scale: [halfX, , halfZ], turnRad} = piece, insetX = halfX - FRAME_INSET_UNITS * HALF, insetZ = halfZ - FRAME_INSET_UNITS * HALF;
    wearSized(piece, "goal", assembler => assembler.add(meshes.goalLight, ...checksOf(insetX, insetZ, 0)).add(meshes.goalDark, ...checksOf(insetX, insetZ, 1)));
    spawnFrame(piece, looks.goal.frameColor);
    const foot = ahead(at, turnRad, halfZ - FLAG_INSET_UNITS, halfX - FLAG_INSET_UNITS);
    spawnVisual(world, "goalPole", {mesh: meshes.flagPole, at: foot, castsShadows: CASTS_SHADOWS});
    spawnVisual(world, "goalFlag", {mesh: meshes.flagCloth, at: foot, castsShadows: CASTS_SHADOWS, part: new FlagPart(at[0], at[1], at[2])});
}

export function dressJumpSocket(piece: Piece): void {
    piece.mesh.color = WHITE_RGB;
    wearSized(piece, "socket", assembler => assembler.add(piece.meshes.jumpSocket, {at: [0, 0, 0]}));
}

export function dressJumpSpring({world, meshes, mesh, entity, at, scale}: Piece): void {
    const pad = world.entityManager.getComponent<Parent>(entity, Parent)?.entity;
    mesh.mesh = meshes.jumpTarget;
    spawnVisual(world, "jumpBellows", {mesh: meshes.jumpBellows, at: raised(at, -scale[1]), part: new BellowsPart(entity, pad)});
}

export function dressLandingMark({meshes, mesh}: Piece): void {
    mesh.mesh = meshes.landingTarget;
}
