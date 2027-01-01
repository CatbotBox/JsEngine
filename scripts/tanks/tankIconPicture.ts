import {EffectLook, TankModel} from "../../demo/tanks/generated/resources";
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
import type {SpriteImage} from "../../src/engine/rendering/2d";
import type {SquareImage} from "../../src/toolchain/build/squareImage";
import {enlargedArt, PLAIN_STAMP, stampOnArt} from "../iconArt";
import type {ArtPoint, StampStyle} from "../iconArt";

export interface TankIconLayout {
    readonly sizePx: number;
    readonly screenPxPerArtPx: number;
    readonly tankBehindMiddleArtPx: number;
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
const GLOW: StampStyle = {tint: Color.hex("#ffb45a"), opacity: 1};
const TREAD_MARKS = {count: 12, spacingUnits: 1, sideUnits: 2, nearestUnits: 2, style: {tint: Color.hex("#0d1014"), opacity: 0.8}};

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
        for (const side of [-sideUnits, sideUnits]) stampOnArt(picture, mark, fromTank(tank, -nearestUnits - step * spacingUnits, side), style);
    }
}

export function tankIconPicture({sizePx, screenPxPerArtPx, tankBehindMiddleArtPx}: TankIconLayout): SquareImage {
    const picture = groundPicture(Math.ceil(sizePx * HALF / screenPxPerArtPx) * SIDES), tank: ArtPoint = {x: -tankBehindMiddleArtPx, y: tankBehindMiddleArtPx}, muzzle = fromTank(tank, BARREL_UNITS, ON_CENTRE_LINE);
    stampTreadMarks(picture, tank);
    stampOnArt(picture, effectPicture(EffectLook.Glow, GLOW_FRAME), muzzle, GLOW);
    stampOnArt(picture, playerTank(), tank, PLAIN_STAMP);
    stampOnArt(picture, effectPicture(EffectLook.Flash, FLASH_FRAME), muzzle, PLAIN_STAMP);
    return enlargedArt(picture, sizePx, screenPxPerArtPx);
}
