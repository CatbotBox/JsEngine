import {WHITE_RGB} from "@jsengine/engine/rendering";
import {MovingPlatform, PlatformAxis} from "../components";
import {BeltRibsPart, FollowingPart, LampPart, SweepArcPart} from "./lookComponents";
import {PartAssembler} from "./partAssembler";
import type {Placement} from "./partAssembler";
import {cornerPlates, CORNER_PLATE_UNITS, edgeModules, framed, modulesAlong, QUARTER_TURN_RAD} from "./partLayouts";
import {ahead, raised, wearSized} from "./piece";
import type {Piece} from "./piece";
import {spawnVisual} from "./visuals";

const HALF = 0.5;
const TWICE = 2;
const BELT = {ribPitchUnits: 0.4, ribInsetUnits: 0.1, drumPitchUnits: 0.5, drumInsetUnits: 0.2};
const PLATFORM = {plankUnits: 0.36, stripePitchUnits: 0.36, railGapUnits: 0.13, railApartUnits: 0.3};
const SWEEPER = {stripePitchUnits: 0.4, endUnits: 0.2, lampAboveUnits: 0.33};
const EVEN = 2;
const FAR_END = Math.PI;

export function dressBelt(piece: Piece): void {
    const {world, meshes, sized, at, scale, turnRad} = piece, [halfX, halfY, halfZ] = scale, topAt = raised(at, halfY);
    const ribs = modulesAlong(TWICE * (halfZ - BELT.ribInsetUnits) - BELT.ribPitchUnits, BELT.ribPitchUnits), drums = modulesAlong(TWICE * (halfZ - BELT.drumInsetUnits), BELT.drumPitchUnits);
    const drumsAlong = (side: number): Placement[] => Array.from({length: drums.count}, (_, index) => ({
        at: [side * halfX, 0, (index + HALF) * drums.pitchUnits - halfZ + BELT.drumInsetUnits], turnRad: -side * QUARTER_TURN_RAD,
    }));
    wearSized(piece, "belt", assembler => assembler.add(meshes.beltSlab, {at: [0, 0, 0], stretch: scale}));
    spawnVisual(world, "beltFrame", {mesh: sized.of("beltFrame", scale, () => framed(meshes, halfX, halfZ).add(meshes.beltDrum, ...drumsAlong(1), ...drumsAlong(-1))), at: topAt, turnRad});
    const ribRows = Array.from({length: ribs.count + 1}, (_, index): Placement => ({at: [0, 0, index * ribs.pitchUnits - halfZ + BELT.ribInsetUnits], stretch: [TWICE * (halfX - BELT.ribInsetUnits), 1, 1]}));
    const [forwardX, , forwardZ] = ahead([0, 0, 0], turnRad, 1);
    spawnVisual(world, "beltRibs", {
        mesh: sized.of("beltRibs", scale, () => new PartAssembler().add(meshes.beltRib, ...ribRows)),
        at: topAt, turnRad, color: piece.looks.belt.ribColor, part: new BeltRibsPart(at[0], at[2], forwardX, forwardZ, ribs.pitchUnits),
    });
}

export function dressBeltArrow({meshes, looks, mesh}: Piece): void {
    mesh.mesh = meshes.beltArrow;
    mesh.color = looks.belt.arrowColor;
}

export function dressPlatform(piece: Piece): void {
    const {world, meshes, sized, entity, at, scale} = piece, [halfX, halfY, halfZ] = scale, platform = world.entityManager.getComponent<MovingPlatform>(entity, MovingPlatform)!;
    const planks = modulesAlong(TWICE * halfZ, PLATFORM.plankUnits), topUnits = halfY;
    const planksOf = (odd: number): Placement[] => Array.from({length: planks.count}, (_, index) => index).filter(index => index % EVEN === odd)
        .map(index => ({at: [0, topUnits, (index + HALF) * planks.pitchUnits - halfZ], stretch: [TWICE * halfX, 1, planks.pitchUnits]}));
    wearSized(piece, "platform", assembler => assembler
        .add(meshes.skirt, {at: [0, 0, 0], stretch: scale})
        .add(meshes.plank, ...planksOf(0)).add(meshes.plankAlternate, ...planksOf(1)));
    const alongZ = platform.axis === PlatformAxis.Z;
    spawnVisual(world, "platformTrim", {
        mesh: sized.of(alongZ ? "trimZ" : "trimX", scale, () => new PartAssembler()
            .add(meshes.hazardRim, ...edgeModules(halfX, halfZ, topUnits, CORNER_PLATE_UNITS, PLATFORM.stripePitchUnits))
            .add(meshes.trimCorner, ...cornerPlates(halfX, halfZ, topUnits))
            .add(platform.axis === PlatformAxis.Y ? undefined : meshes.axisArrows, {at: [0, topUnits, 0], turnRad: alongZ ? QUARTER_TURN_RAD : 0})),
        at, part: new FollowingPart(entity),
    });
    if (platform.axis !== PlatformAxis.Y) spawnGuide(piece, platform, alongZ);
}

function spawnGuide({world, meshes, sized, at, scale: [halfX, halfY, halfZ]}: Piece, {minUnits, maxUnits}: MovingPlatform, alongZ: boolean): void {
    const lengthUnits = maxUnits - minUnits + TWICE * (alongZ ? halfZ : halfX), middle = (minUnits + maxUnits) * HALF, y = at[1] - halfY - PLATFORM.railGapUnits;
    const rail = (side: number): Placement => ({at: [0, 0, side * PLATFORM.railApartUnits], stretch: [lengthUnits, 1, 1]});
    spawnVisual(world, "platformGuide", {
        mesh: sized.of("guide", [lengthUnits, 1, 1], () => new PartAssembler().add(meshes.guideRail, rail(-1), rail(1))),
        at: alongZ ? [at[0], y, middle] : [middle, y, at[2]], turnRad: alongZ ? QUARTER_TURN_RAD : 0,
    });
}

export function dressSweeperPart(piece: Piece): void {
    const {world, meshes, looks, mesh, at, scale: [halfX, , halfZ]} = piece;
    mesh.color = WHITE_RGB;
    if (halfX === halfZ) {
        mesh.mesh = meshes.hub;
        spawnVisual(world, "sweeperLamp", {mesh: meshes.lamp, at: raised(at, SWEEPER.lampAboveUnits), color: looks.sweeper.lampColor, part: new LampPart()});
        return;
    }
    const stripes = modulesAlong(TWICE * (halfX - SWEEPER.endUnits), SWEEPER.stripePitchUnits);
    wearSized(piece, "arm", assembler => assembler
        .add(meshes.armStripe, ...Array.from({length: stripes.count}, (_, index): Placement => ({at: [SWEEPER.endUnits - halfX + index * stripes.pitchUnits, 0, 0], stretch: [stripes.pitchUnits, 1, 1]})))
        .add(meshes.armEnd, {at: [halfX - SWEEPER.endUnits, 0, 0]}, {at: [SWEEPER.endUnits - halfX, 0, 0], turnRad: FAR_END}));
    spawnVisual(world, "sweepArc", {mesh: undefined, at: [at[0], 0, at[2]], color: looks.sweeper.arcColor, part: new SweepArcPart(piece.entity, halfX)});
}
