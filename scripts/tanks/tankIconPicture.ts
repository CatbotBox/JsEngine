import {EffectLook, TankModel} from "../../demo/tanks/generated/config";
import {ArtCanvas} from "../../demo/tanks/scripts/art/artCanvas";
import {ArtNoise} from "../../demo/tanks/scripts/art/artNoise";
import {ARENA_THEMES} from "../../demo/tanks/scripts/art/arenaThemes";
import {drawnTreadMark} from "../../demo/tanks/scripts/art/decalArt";
import {drawnEffect} from "../../demo/tanks/scripts/art/effectArt";
import {paintGround} from "../../demo/tanks/scripts/art/groundArt";
import {drawnTank, drawnTankBody} from "../../demo/tanks/scripts/art/tankArt";
import type {TankRim} from "../../demo/tanks/scripts/art/tankArt";
import {directionXOf, directionYOf, RAD_PER_DIRECTION} from "../../demo/tanks/scripts/directions";
import {turnedPicture} from "../../src/engine/particles/turnedPicture";
import {Color} from "../../src/engine/rendering";
import {CHANNEL_MASK, GREEN_SHIFT, RED_SHIFT} from "../../src/engine/rendering/packedRgb";
import type {SpriteImage} from "../../src/engine/rendering/2d";
import type {SquareImage} from "../../src/toolchain/build/squareImage";
import {ALPHA, OPAQUE_ALPHA, RGBA_CHANNELS} from "../appIconDrawing";

export interface TankIconLayout {
    readonly sizePx: number;
    readonly screenPxPerArtPx: number;
    readonly tankBehindMiddleArtPx: number;
}

interface ArtPoint {
    readonly x: number;
    readonly y: number;
}

interface StampStyle {
    readonly tint: Color;
    readonly opacity: number;
}

const HALF = 0.5;
const SIDES = 2;
const ART_PX_PER_UNIT = 5;
const UP_RIGHT_DIRECTION = 14;
const PLAYER_TINT = Color.hex("#40c0ff");
const OWN_TANK_RIM: TankRim = {rgb: Color.hex("#f2fbff")};
const UNDAMAGED = 0;
const AT_REST = 0;
const GROUND = ARENA_THEMES.bunkers.ground;
const GROUND_SEED = 5;
const BARREL_UNITS = 4.5;
const FLASH_FRAME = 1;
const GLOW_FRAME = 0;
const ON_CENTRE_LINE = 0;
const FIRST_ROW = 0;
const PLAIN: StampStyle = {tint: Color.WHITE, opacity: 1};
const GLOW: StampStyle = {tint: Color.hex("#ffb45a"), opacity: 1};
const TREAD_MARKS = {count: 12, spacingUnits: 1, sideUnits: 2, nearestUnits: 2, style: {tint: Color.hex("#0d1014"), opacity: 0.8}};
const BLUE_SHIFT = 0;
const TINT_SHIFTS: readonly number[] = [RED_SHIFT, GREEN_SHIFT, BLUE_SHIFT];

function stamp(picture: SpriteImage, sprite: SpriteImage, middle: ArtPoint, {tint, opacity}: StampStyle): void {
    const left = Math.round(middle.x + (picture.sizeX - sprite.sizeX) * HALF), top = Math.round(middle.y + (picture.sizeY - sprite.sizeY) * HALF);
    for (let row = Math.max(0, -top); row < Math.min(sprite.sizeY, picture.sizeY - top); row++) {
        for (let column = Math.max(0, -left); column < Math.min(sprite.sizeX, picture.sizeX - left); column++) {
            const from = (row * sprite.sizeX + column) * RGBA_CHANNELS, to = ((row + top) * picture.sizeX + column + left) * RGBA_CHANNELS;
            const cover = sprite.rgba[from + ALPHA] / OPAQUE_ALPHA * opacity;
            TINT_SHIFTS.forEach((shift, channel) => {
                const tinted = sprite.rgba[from + channel] * (tint >> shift & CHANNEL_MASK) / CHANNEL_MASK;
                picture.rgba[to + channel] = Math.round(picture.rgba[to + channel] * (1 - cover) + tinted * cover);
            });
        }
    }
}

function fromTank(tank: ArtPoint, aheadUnits: number, rightUnits: number): ArtPoint {
    const forwardX = directionXOf(UP_RIGHT_DIRECTION), forwardY = directionYOf(UP_RIGHT_DIRECTION);
    return {
        x: tank.x + (forwardX * aheadUnits - forwardY * rightUnits) * ART_PX_PER_UNIT,
        y: tank.y + (forwardY * aheadUnits + forwardX * rightUnits) * ART_PX_PER_UNIT,
    };
}

function effectPicture(look: EffectLook, frame: number): SpriteImage {
    const [clip] = drawnEffect(look, ART_PX_PER_UNIT).clips;
    return turnedPicture(clip.frames[frame], UP_RIGHT_DIRECTION * RAD_PER_DIRECTION);
}

function groundPicture(artPxAcross: number): SpriteImage {
    const units = artPxAcross / ART_PX_PER_UNIT, ground = new ArtCanvas(units, units, ART_PX_PER_UNIT);
    paintGround(ground, GROUND, new ArtNoise(GROUND_SEED), FIRST_ROW, ground.height);
    return ground.toImage();
}

function playerTank(): SpriteImage {
    const body = drawnTankBody(TankModel.Allrounder, UP_RIGHT_DIRECTION, PLAYER_TINT, UNDAMAGED, AT_REST, ART_PX_PER_UNIT);
    return drawnTank(TankModel.Allrounder, UP_RIGHT_DIRECTION, PLAYER_TINT, AT_REST, body, OWN_TANK_RIM);
}

function stampTreadMarks(picture: SpriteImage, tank: ArtPoint): void {
    const {count, spacingUnits, sideUnits, nearestUnits, style} = TREAD_MARKS, mark = drawnTreadMark(UP_RIGHT_DIRECTION, ART_PX_PER_UNIT);
    for (let step = 0; step < count; step++) {
        for (const side of [-sideUnits, sideUnits]) stamp(picture, mark, fromTank(tank, -nearestUnits - step * spacingUnits, side), style);
    }
}

function enlarged(art: SpriteImage, sizePx: number, screenPxPerArtPx: number): SquareImage {
    const rgba = new Uint8Array(sizePx * sizePx * RGBA_CHANNELS), artPx = (px: number): number => Math.floor((px - sizePx * HALF) / screenPxPerArtPx) + art.sizeX * HALF;
    for (let y = 0; y < sizePx; y++) {
        for (let x = 0; x < sizePx; x++) {
            const from = (artPx(y) * art.sizeX + artPx(x)) * RGBA_CHANNELS;
            rgba.set(art.rgba.subarray(from, from + RGBA_CHANNELS), (y * sizePx + x) * RGBA_CHANNELS);
        }
    }
    return {sizePx, rgba};
}

export function tankIconPicture({sizePx, screenPxPerArtPx, tankBehindMiddleArtPx}: TankIconLayout): SquareImage {
    const picture = groundPicture(Math.ceil(sizePx * HALF / screenPxPerArtPx) * SIDES), tank: ArtPoint = {x: -tankBehindMiddleArtPx, y: tankBehindMiddleArtPx}, muzzle = fromTank(tank, BARREL_UNITS, ON_CENTRE_LINE);
    stampTreadMarks(picture, tank);
    stamp(picture, effectPicture(EffectLook.Glow, GLOW_FRAME), muzzle, GLOW);
    stamp(picture, playerTank(), tank, PLAIN);
    stamp(picture, effectPicture(EffectLook.Flash, FLASH_FRAME), muzzle, PLAIN);
    return enlarged(picture, sizePx, screenPxPerArtPx);
}
