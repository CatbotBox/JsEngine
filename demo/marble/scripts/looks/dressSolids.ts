import {CASTS_SHADOWS, spawnVisual} from "./visuals";
import {BumperCapPart, HaloPart, JewelPart} from "./lookComponents";
import {raised} from "./piece";
import type {Piece} from "./piece";

const WITHOUT_MESH = undefined;

export function dressBumper({world, meshes, mesh, entity, at, scale}: Piece): void {
    const foot = raised(at, -scale[1]);
    mesh.mesh = meshes.bumperBody;
    spawnVisual(world, "bumperCap", {mesh: meshes.bumperCap, at: foot, castsShadows: CASTS_SHADOWS, part: new BumperCapPart(entity, foot[1])});
}

export function dressGem({world, meshes, looks, mesh, entity, at, scale}: Piece): void {
    mesh.mesh = WITHOUT_MESH;
    spawnVisual(world, "jewel", {mesh: meshes.jewel, at, scale, castsShadows: CASTS_SHADOWS, part: new JewelPart(entity)});
    const {radiusUnits, color} = looks.gemHalo;
    spawnVisual(world, "gemHalo", {mesh: WITHOUT_MESH, at, scale: [radiusUnits, 1, radiusUnits], color, part: new HaloPart(entity)});
}

export function dressSparkle({meshes, mesh}: Piece): void {
    mesh.mesh = meshes.spark;
}

export function dressRaceGhost({meshes, mesh}: Piece): void {
    mesh.mesh = meshes.raceGhost;
}
