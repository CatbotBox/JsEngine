import {Color} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {FULL_TURN_RAD} from "@jsengine/engine/math";
import {DIRECTIONS} from "../directions";
import {ArtCanvas} from "./artCanvas";
import {disc, line, ring} from "./artKit";
import {mixedRgb} from "../look/pixelCanvas";
import {paintParts} from "./artParts";
import type {ArtFrame, ArtPart} from "./artParts";
import {TankModel} from "../../generated/resources";
import {LINK_UNITS, TANK_BLUEPRINTS} from "./tankBlueprints";
import {tankDamageParts, WRECK_TURRET_SHIFT, wreckParts} from "./tankDamage";

export const FINE_TREAD_PHASES = 3;
export const RECOIL_STEPS = 3;

const CANVAS_UNITS = 12.4;
const HEAVY_CANVAS_UNITS = 14.4;
const RECOIL_UNITS = 1;
const OUTLINE_RGB = Color.hex("#0a0c0f");
const SHADOW_COLUMNS = 2;
const SHADOW_ROWS = 3;
const SHADOW_OPACITY = 0.4;
const NO_TURN = 0;
const FLASH_RGB = Color.hex("#ffffff");
const FLASH_SHARE = 0.6;
const BUBBLE_UNITS = 3.5;

export interface TankRim {
    readonly rgb?: Color;
    readonly glows?: true;
    readonly bubble?: true;
}

const NO_RIM: TankRim = {};

function bubbleParts(rgb: Color): readonly ArtPart[] {
    return [
        disc(NO_TURN, NO_TURN, BUBBLE_UNITS, {rgb, opacity: 0.16}),
        ring(NO_TURN, NO_TURN, BUBBLE_UNITS, 0.17, {rgb, opacity: 0.85}),
        line([-2, -1.4], [-1.1, -2.2], 0.17, {rgb: FLASH_RGB, opacity: 0.8}),
    ];
}

function turretFrame(frame: ArtFrame, turretX: number, shift: ArtFrame | undefined): ArtFrame {
    const x = turretX + (shift?.x ?? NO_TURN), y = shift?.y ?? NO_TURN, cos = Math.cos(frame.turnRad), sin = Math.sin(frame.turnRad);
    return {...frame, x: frame.x + x * cos - y * sin, y: frame.y + x * sin + y * cos, turnRad: frame.turnRad + (shift?.turnRad ?? NO_TURN)};
}

function gunInTurret(parts: readonly ArtPart[], turretX: number, frame: ArtFrame, shift: ArtFrame | undefined): ArtFrame {
    const mount = turretFrame(frame, turretX, shift);
    return {...mount, x: mount.x - turretX * Math.cos(mount.turnRad), y: mount.y - turretX * Math.sin(mount.turnRad)};
}

function turnOf(direction: number): number {
    return direction * FULL_TURN_RAD / DIRECTIONS;
}

function finished(canvas: ArtCanvas, rim: TankRim): SpriteImage {
    canvas.outlineBeneath(OUTLINE_RGB);
    if (rim.rgb !== undefined) canvas.outlineBeneath(rim.rgb);
    canvas.shadowBeneath(SHADOW_COLUMNS, SHADOW_ROWS, SHADOW_OPACITY);
    return canvas.toTrimmedImage();
}

function tankCanvas(model: TankModel, pixelsPerUnit: number): ArtCanvas {
    const units = model === TankModel.Heavy ? HEAVY_CANVAS_UNITS : CANVAS_UNITS;
    return new ArtCanvas(units, units, pixelsPerUnit);
}

export function drawnTankBody(model: TankModel, direction: number, tint: Color, damage: number, recoilStep: number, pixelsPerUnit: number): ArtCanvas {
    const canvas = tankCanvas(model, pixelsPerUnit), blueprint = TANK_BLUEPRINTS[model];
    const frame: ArtFrame = {x: NO_TURN, y: NO_TURN, turnRad: turnOf(direction), tint, slideUnits: RECOIL_UNITS * recoilStep / RECOIL_STEPS};
    paintParts(canvas, blueprint.hull, frame);
    paintParts(canvas, tankDamageParts(model, damage), frame);
    paintParts(canvas, blueprint.gun, frame);
    paintParts(canvas, blueprint.turret, turretFrame(frame, blueprint.turretX, undefined));
    return canvas;
}

export function drawnTank(model: TankModel, direction: number, tint: Color, treadPhase: number, body: ArtCanvas, rim: TankRim = NO_RIM): SpriteImage {
    const canvas = tankCanvas(model, body.pixelsPerUnit), frame: ArtFrame = {x: NO_TURN, y: NO_TURN, turnRad: turnOf(direction), tint, rollUnits: LINK_UNITS * treadPhase / FINE_TREAD_PHASES};
    paintParts(canvas, TANK_BLUEPRINTS[model].tracks, frame);
    canvas.paintOver(body);
    if (rim.bubble !== true || rim.rgb === undefined) return finished(canvas, rim);
    paintParts(canvas, bubbleParts(rim.rgb), {...frame, turnRad: NO_TURN});
    return finished(canvas, {});
}

export function drawnWreck(model: TankModel, direction: number, tint: Color, pixelsPerUnit: number): SpriteImage {
    const canvas = tankCanvas(model, pixelsPerUnit), blueprint = TANK_BLUEPRINTS[model];
    const frame: ArtFrame = {x: NO_TURN, y: NO_TURN, turnRad: turnOf(direction), tint};
    paintParts(canvas, wreckParts(blueprint.tracks), frame);
    paintParts(canvas, wreckParts(blueprint.hull), frame);
    paintParts(canvas, tankDamageParts(model, Number.POSITIVE_INFINITY), frame);
    paintParts(canvas, wreckParts(blueprint.gun), gunInTurret(blueprint.gun, blueprint.turretX, frame, WRECK_TURRET_SHIFT));
    paintParts(canvas, wreckParts(blueprint.turret), turretFrame(frame, blueprint.turretX, WRECK_TURRET_SHIFT));
    return finished(canvas, NO_RIM);
}

export function drawnFlash(model: TankModel, direction: number, tint: Color, pixelsPerUnit: number): SpriteImage {
    const canvas = tankCanvas(model, pixelsPerUnit), blueprint = TANK_BLUEPRINTS[model], frame: ArtFrame = {x: NO_TURN, y: NO_TURN, turnRad: turnOf(direction), tint};
    const lit = (parts: readonly ArtPart[]): readonly ArtPart[] => parts.map(({tone, mix, stripes, casts, relief, rgb, ...part}): ArtPart => ({...part, rgb: mixedRgb(rgb ?? tint, FLASH_RGB, FLASH_SHARE)}));
    paintParts(canvas, lit([...blueprint.tracks, ...blueprint.hull, ...blueprint.gun]), frame);
    paintParts(canvas, lit(blueprint.turret), turretFrame(frame, blueprint.turretX, undefined));
    return finished(canvas, NO_RIM);
}
