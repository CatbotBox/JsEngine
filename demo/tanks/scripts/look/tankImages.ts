import {Resource} from "@jsengine/engine/core";
import {WHITE_RGB} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import type {LookConfig, TankShapeKind} from "../../generated/config";
import {DIRECTIONS} from "../directions";
import {mixedRgb, PixelCanvas, scaledRgb} from "./pixelCanvas";
import {partAt, TankPart, tankPartsFacing} from "./tankShape";
import type {TankParts} from "./tankShape";

export const TREAD_PHASES = 2;

const SCORCH_RADIUS_PIXELS = 4.2;
const EMBER_SPACING = 7;
const EMBER_X_WEIGHT = 5;
const EMBER_Y_WEIGHT = 3;
const WRECK_TURRET_FACTOR = 0.75;
const EMBER_REMAINDER = 0;
const LAST_PIXEL_OFFSET = 1;
const HALVES = 2;
const NO_RECOIL = 0;
const RESTING_PHASE = 0;
const LINKED_PHASE = 1;
const BARREL_STEPS = 10;
const NO_DAMAGE = 0;
const FIRST_DAMAGE = 1;
const CRACK_SPACING = 4;
const CRACK_X_WEIGHT = 3;
const CRACK_Y_WEIGHT = 7;
const CRACK_EMBER_PATTERN = 0;
const DARKENING_PER_DAMAGE = 0.25;
const FULLY_DARKENED = 1;

type PartRgb = (part: TankPart, x: number, y: number) => number;

function isTrackOrGun(part: TankPart): boolean {
    return part === TankPart.Tread || part === TankPart.TreadLink || part === TankPart.Barrel;
}

function partRgb(part: TankPart, tint: number, treadPhase: number, look: LookConfig): number {
    switch (part) {
        case TankPart.Tread: return treadPhase === LINKED_PHASE ? look.treadLinkRgb : look.treadRgb;
        case TankPart.TreadLink: return treadPhase === LINKED_PHASE ? look.treadRgb : look.treadLinkRgb;
        case TankPart.Hull: return scaledRgb(tint, look.hullShadeFactor);
        case TankPart.Turret: return mixedRgb(tint, WHITE_RGB, look.turretLightenFraction);
        case TankPart.Barrel: return look.barrelRgb;
        default: return tint;
    }
}

function damagedRgb(part: TankPart, x: number, y: number, direction: number, damage: number, rgb: number, look: LookConfig): number {
    if (damage === NO_DAMAGE || isTrackOrGun(part)) return rgb;
    const pattern = (x * CRACK_X_WEIGHT + y * CRACK_Y_WEIGHT + direction) % CRACK_SPACING;
    if (pattern === CRACK_EMBER_PATTERN && damage > FIRST_DAMAGE) return look.wreckEmberRgb;
    if (pattern < damage) return look.wreckRgb;
    return mixedRgb(rgb, look.wreckRgb, Math.min(FULLY_DARKENED, damage * DARKENING_PER_DAMAGE));
}

function wreckRgb(part: TankPart, x: number, y: number, direction: number, look: LookConfig): number {
    if (isTrackOrGun(part)) return look.wreckTreadRgb;
    if (part === TankPart.Turret) return scaledRgb(look.wreckRgb, WRECK_TURRET_FACTOR);
    return (x * EMBER_X_WEIGHT + y * EMBER_Y_WEIGHT + direction) % EMBER_SPACING === EMBER_REMAINDER ? look.wreckEmberRgb : look.wreckRgb;
}

function isScorched(imagePixels: number, x: number, y: number): boolean {
    const centre = (imagePixels - LAST_PIXEL_OFFSET) / HALVES;
    return Math.hypot(x - centre, y - centre) <= SCORCH_RADIUS_PIXELS;
}

class ShapeImages {
    public readonly parts: readonly TankParts[];
    public readonly byTint = new Map<number, (SpriteImage | undefined)[]>();
    public readonly wrecks: SpriteImage[];
    public readonly flashes: SpriteImage[];

    public constructor(shape: TankShapeKind, look: LookConfig) {
        this.parts = Array.from({length: DIRECTIONS}, (_, direction) => tankPartsFacing(shape, direction));
        this.wrecks = Array.from({length: DIRECTIONS}, (_, direction) => this.drawn(direction, NO_RECOIL, (part, x, y) => wreckRgb(part, x, y, direction, look), look));
        this.flashes = Array.from({length: DIRECTIONS}, (_, direction) => this.drawn(direction, NO_RECOIL, () => WHITE_RGB));
    }

    public drawn(direction: number, retractedBarrelPixels: number, rgbOf: PartRgb, scorchLookOrNone?: LookConfig): SpriteImage {
        const parts = this.parts[direction], pixels = parts.imagePixels, canvas = new PixelCanvas(pixels, pixels);
        for (let y = 0; y < pixels; y++) {
            for (let x = 0; x < pixels; x++) {
                const part = partAt(parts, y * pixels + x, retractedBarrelPixels);
                if (part !== TankPart.None) canvas.paint(x, y, rgbOf(part, x, y));
                else if (scorchLookOrNone !== undefined && isScorched(pixels, x, y)) canvas.paint(x, y, scorchLookOrNone.scorchRgb, scorchLookOrNone.scorchOpacity);
            }
        }
        return canvas.toImage();
    }
}

export class TankImages extends Resource {
    private readonly _shapes = new Map<TankShapeKind, ShapeImages>();
    private _look: LookConfig | undefined;

    public use(look: LookConfig): void {
        if (look === this._look) return;
        this._look = look;
        this._shapes.clear();
    }

    public barrelPixels(shape: TankShapeKind, direction: number): number {
        return this.shapeImages(shape).parts[direction].barrelPixels;
    }

    public facing(shape: TankShapeKind, direction: number, tint: number, damage: number, retractedBarrelPixels: number = NO_RECOIL, treadPhase: number = RESTING_PHASE): SpriteImage {
        const images = this.shapeImages(shape), look = this._look!, barrelPixels = images.parts[direction].barrelPixels;
        let cached = images.byTint.get(tint);
        if (cached === undefined) {
            cached = [];
            images.byTint.set(tint, cached);
        }
        const retracted = Math.min(Math.max(NO_RECOIL, retractedBarrelPixels), barrelPixels), phase = treadPhase % TREAD_PHASES;
        const key = ((damage * DIRECTIONS + direction) * BARREL_STEPS + retracted) * TREAD_PHASES + phase;
        let image = cached[key];
        if (image === undefined) {
            image = images.drawn(direction, retracted, (part, x, y) => damagedRgb(part, x, y, direction, damage, partRgb(part, tint, phase, look), look));
            cached[key] = image;
        }
        return image;
    }

    public wreck(shape: TankShapeKind, direction: number): SpriteImage {
        return this.shapeImages(shape).wrecks[direction];
    }

    public flash(shape: TankShapeKind, direction: number): SpriteImage {
        return this.shapeImages(shape).flashes[direction];
    }

    private shapeImages(shape: TankShapeKind): ShapeImages {
        let images = this._shapes.get(shape);
        if (images === undefined) {
            images = new ShapeImages(shape, this._look!);
            this._shapes.set(shape, images);
        }
        return images;
    }
}
