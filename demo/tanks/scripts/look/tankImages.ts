import {Resource} from "@jsengine/engine/core";
import {WHITE_RGB} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import type {LookConfig, TankShapeKind} from "../../generated/config";
import {DIRECTIONS} from "../directions";
import {mixedRgb, PixelCanvas, scaledRgb} from "./pixelCanvas";
import {TankPart, tankPartsFacing, tankShapeOf} from "./tankShape";
import type {TankShape} from "./tankShape";

const SCORCH_RADIUS_PIXELS = 4.2;
const EMBER_SPACING = 7;
const EMBER_X_WEIGHT = 5;
const EMBER_Y_WEIGHT = 3;
const WRECK_TURRET_FACTOR = 0.75;
const EMBER_REMAINDER = 0;
const LAST_PIXEL_OFFSET = 1;
const HALVES = 2;
const NO_DAMAGE = 0;
const FIRST_DAMAGE = 1;
const CRACK_SPACING = 4;
const CRACK_X_WEIGHT = 3;
const CRACK_Y_WEIGHT = 7;
const CRACK_EMBER_PATTERN = 0;
const DARKENING_PER_DAMAGE = 0.25;
const FULLY_DARKENED = 1;

function partRgb(part: TankPart, tint: number, look: LookConfig): number {
    switch (part) {
        case TankPart.Tread: return look.treadRgb;
        case TankPart.Hull: return scaledRgb(tint, look.hullShadeFactor);
        case TankPart.Turret: return mixedRgb(tint, WHITE_RGB, look.turretLightenFraction);
        case TankPart.Barrel: return look.barrelRgb;
        default: return tint;
    }
}

function damagedRgb(part: TankPart, x: number, y: number, direction: number, damage: number, rgb: number, look: LookConfig): number {
    if (damage === NO_DAMAGE || part === TankPart.Tread || part === TankPart.Barrel) return rgb;
    const pattern = (x * CRACK_X_WEIGHT + y * CRACK_Y_WEIGHT + direction) % CRACK_SPACING;
    if (pattern === CRACK_EMBER_PATTERN && damage > FIRST_DAMAGE) return look.wreckEmberRgb;
    if (pattern < damage) return look.wreckRgb;
    return mixedRgb(rgb, look.wreckRgb, Math.min(FULLY_DARKENED, damage * DARKENING_PER_DAMAGE));
}

function wreckRgb(part: TankPart, x: number, y: number, direction: number, look: LookConfig): number {
    if (part === TankPart.Tread || part === TankPart.Barrel) return look.wreckTreadRgb;
    if (part === TankPart.Turret) return scaledRgb(look.wreckRgb, WRECK_TURRET_FACTOR);
    return (x * EMBER_X_WEIGHT + y * EMBER_Y_WEIGHT + direction) % EMBER_SPACING === EMBER_REMAINDER ? look.wreckEmberRgb : look.wreckRgb;
}

function isScorched(shape: TankShape, x: number, y: number): boolean {
    const centre = (shape.imagePixels - LAST_PIXEL_OFFSET) / HALVES;
    return Math.hypot(x - centre, y - centre) <= SCORCH_RADIUS_PIXELS;
}

class ShapeImages {
    public readonly parts: TankPart[][];
    public readonly byTint = new Map<number, SpriteImage[][]>();
    public readonly wrecks: SpriteImage[];
    public readonly flashes: SpriteImage[];

    public constructor(public readonly shape: TankShape, look: LookConfig) {
        this.parts = Array.from({length: DIRECTIONS}, (_, direction) => tankPartsFacing(shape, direction));
        this.wrecks = Array.from({length: DIRECTIONS}, (_, direction) => this.drawn(direction, (part, x, y) => wreckRgb(part, x, y, direction, look), look));
        this.flashes = Array.from({length: DIRECTIONS}, (_, direction) => this.drawn(direction, () => WHITE_RGB));
    }

    public drawn(direction: number, rgbOf: (part: TankPart, x: number, y: number) => number, scorchLookOrNone?: LookConfig): SpriteImage {
        const pixels = this.shape.imagePixels, canvas = new PixelCanvas(pixels, pixels), parts = this.parts[direction];
        for (let y = 0; y < pixels; y++) {
            for (let x = 0; x < pixels; x++) {
                const part = parts[y * pixels + x];
                if (part !== TankPart.None) canvas.paint(x, y, rgbOf(part, x, y));
                else if (scorchLookOrNone !== undefined && isScorched(this.shape, x, y)) canvas.paint(x, y, scorchLookOrNone.scorchRgb, scorchLookOrNone.scorchOpacity);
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

    public facing(shapeKind: TankShapeKind, direction: number, tint: number, damage: number): SpriteImage {
        const images = this.shapeImages(shapeKind), look = this._look!;
        let byDamage = images.byTint.get(tint);
        if (byDamage === undefined) {
            byDamage = [];
            images.byTint.set(tint, byDamage);
        }
        let facings = byDamage[damage];
        if (facings === undefined) {
            facings = Array.from({length: DIRECTIONS}, (_, facing) => images.drawn(facing, (part, x, y) => damagedRgb(part, x, y, facing, damage, partRgb(part, tint, look), look)));
            byDamage[damage] = facings;
        }
        return facings[direction];
    }

    public wreck(shapeKind: TankShapeKind, direction: number): SpriteImage {
        return this.shapeImages(shapeKind).wrecks[direction];
    }

    public flash(shapeKind: TankShapeKind, direction: number): SpriteImage {
        return this.shapeImages(shapeKind).flashes[direction];
    }

    private shapeImages(shapeKind: TankShapeKind): ShapeImages {
        let images = this._shapes.get(shapeKind);
        if (images === undefined) {
            images = new ShapeImages(tankShapeOf(shapeKind), this._look!);
            this._shapes.set(shapeKind, images);
        }
        return images;
    }
}
