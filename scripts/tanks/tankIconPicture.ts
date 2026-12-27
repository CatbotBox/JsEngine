import {ArtCanvas} from "../../demo/tanks/scripts/art/artCanvas";
import {ARENA_THEMES} from "../../demo/tanks/scripts/art/arenaThemes";
import {box, disc, polygon} from "../../demo/tanks/scripts/art/artKit";
import {LIGHT_X, LIGHT_Y} from "../../demo/tanks/scripts/art/artParts";
import type {ArtPart} from "../../demo/tanks/scripts/art/artParts";
import {TANK_BLUEPRINTS} from "../../demo/tanks/scripts/art/tankBlueprints";
import {TankModel} from "../../demo/tanks/generated/config";
import type {SquareImage} from "../../src/toolchain/build/squareImage";
import {paintLargeOutline, paintLargeParts} from "./largeArtPainter";
import type {LargeFrame} from "./largeArtPainter";

export interface TankIconLayout {
    readonly unitsAcross: number;
    readonly middleAheadUnits: number;
}

const LARGE_PICTURE_PX = 2048;
const HALF = 0.5;
const OPAQUE = 1;
const TURN_RAD = -Math.PI / 4;
const PLAYER_TINT = 0x40c0ff;
const OUTLINE_RGB = 0x0a0c0f;
const OUTLINE_UNITS = 0.18;
const SHADOW = {xUnits: 0.45, yUnits: 0.7, blurUnits: 0.18, opacity: 0.5};
const {ground: GROUND} = ARENA_THEMES.bunkers;
const GROUND_LIGHT = {middle: 1.12, slope: 0.34};
const PRINTS = {count: 14, everyUnits: 0.6, nearestX: -2.8, y: 1.8, halfX: 0.17, halfY: 0.6, opacity: 0.55};
const MUZZLE_X = 4.6;
const FLAME_RGB = 0xffa63a;
const HOT_RGB = 0xfff3c4;
const WHITE = 0xffffff;
const GLOW = {ahead: 0.7, radiusUnits: 3.4, opacity: 0.6};

const FLASH: readonly ArtPart[] = [
    polygon([[-0.3, 0], [0.45, -0.7], [2, 0], [0.45, 0.7]], 0, {rgb: FLAME_RGB}),
    polygon([[-0.2, 0.1], [0.3, 1.35], [0.85, 0.2]], 0, {rgb: FLAME_RGB, mirrored: true}),
    polygon([[-0.1, 0], [0.45, -0.42], [1.4, 0], [0.45, 0.42]], 0, {rgb: HOT_RGB}),
    disc(0.38, 0, 0.27, {rgb: WHITE}),
];

function ahead(frame: LargeFrame, units: number): LargeFrame {
    return {...frame, x: frame.x + Math.cos(frame.turnRad) * units, y: frame.y + Math.sin(frame.turnRad) * units};
}

function trackPrints(): readonly ArtPart[] {
    const {count, everyUnits, nearestX, y, halfX, halfY, opacity} = PRINTS;
    return Array.from({length: count}, (_, print) => box(nearestX - print * everyUnits, y, halfX, halfY, 0, {rgb: GROUND.seamRgb, opacity, mirrored: true}));
}

function lightGround(canvas: ArtCanvas, unitsAcross: number): void {
    for (let row = 0; row < canvas.height; row++) {
        for (let column = 0; column < canvas.width; column++) {
            const towardLight = (canvas.xUnitsAt(column) * LIGHT_X + canvas.yUnitsAt(row) * LIGHT_Y) / unitsAcross;
            canvas.light(column, row, GROUND_LIGHT.middle + GROUND_LIGHT.slope * towardLight);
        }
    }
}

function paintGlow(canvas: ArtCanvas, centre: LargeFrame): void {
    for (let row = 0; row < canvas.height; row++) {
        for (let column = 0; column < canvas.width; column++) {
            const nearness = OPAQUE - Math.hypot(canvas.xUnitsAt(column) - centre.x, canvas.yUnitsAt(row) - centre.y) / GLOW.radiusUnits;
            if (nearness > 0) canvas.blend(column, row, FLAME_RGB, OPAQUE, nearness * nearness * GLOW.opacity);
        }
    }
}

function paintedTank(unitsAcross: number, pixelsPerUnit: number, frame: LargeFrame): ArtCanvas {
    const tank = new ArtCanvas(unitsAcross, unitsAcross, pixelsPerUnit), {tracks, hull, gun, turret, turretX} = TANK_BLUEPRINTS[TankModel.Allrounder], turretFrame = ahead(frame, turretX);
    paintLargeOutline(tank, [...tracks, ...hull, ...gun], frame, OUTLINE_RGB, OUTLINE_UNITS);
    paintLargeOutline(tank, turret, turretFrame, OUTLINE_RGB, OUTLINE_UNITS);
    paintLargeParts(tank, [...tracks, ...hull, ...gun], frame);
    paintLargeParts(tank, turret, turretFrame);
    tank.softShadowBeneath(SHADOW.xUnits, SHADOW.yUnits, SHADOW.blurUnits, SHADOW.opacity);
    return tank;
}

export function tankIconPicture({unitsAcross, middleAheadUnits}: TankIconLayout): SquareImage {
    const pixelsPerUnit = LARGE_PICTURE_PX / unitsAcross, picture = new ArtCanvas(unitsAcross, unitsAcross, pixelsPerUnit);
    const level: LargeFrame = {x: 0, y: 0, turnRad: 0, tint: GROUND.rgb}, frame = ahead({x: 0, y: 0, turnRad: TURN_RAD, tint: PLAYER_TINT}, -middleAheadUnits), muzzle = ahead(frame, MUZZLE_X);
    paintLargeParts(picture, [box(0, 0, unitsAcross, unitsAcross, 0, {})], level);
    paintLargeParts(picture, trackPrints(), frame);
    lightGround(picture, unitsAcross);
    paintGlow(picture, ahead(muzzle, GLOW.ahead));
    picture.paintOver(paintedTank(unitsAcross, pixelsPerUnit, frame));
    paintLargeParts(picture, FLASH, muzzle);
    return {sizePx: picture.width, rgba: picture.toImage().rgba};
}
