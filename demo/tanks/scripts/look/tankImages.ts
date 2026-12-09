import {Resource} from "@jsengine/engine/core";
import {WHITE_RGB} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import type {LookConfig} from "../../generated/config";
import {DIRECTIONS} from "../directions";
import {mixedRgb, PixelCanvas, scaledRgb} from "./pixelCanvas";
import {TANK_IMAGE_PIXELS, TankPart, tankPartsFacing} from "./tankShape";

const CENTRE_PIXEL = (TANK_IMAGE_PIXELS - 1) / 2;
const SCORCH_RADIUS_PIXELS = 4.2;
const EMBER_SPACING = 7;
const EMBER_X_WEIGHT = 5;
const EMBER_Y_WEIGHT = 3;
const WRECK_TURRET_FACTOR = 0.75;
const EMBER_REMAINDER = 0;

function partRgb(part: TankPart, tint: number, look: LookConfig): number {
    switch (part) {
        case TankPart.Tread: return look.treadRgb;
        case TankPart.Hull: return scaledRgb(tint, look.hullShadeFactor);
        case TankPart.Turret: return mixedRgb(tint, WHITE_RGB, look.turretLightenFraction);
        case TankPart.Barrel: return look.barrelRgb;
        default: return tint;
    }
}

function wreckRgb(part: TankPart, x: number, y: number, direction: number, look: LookConfig): number {
    if (part === TankPart.Tread || part === TankPart.Barrel) return look.wreckTreadRgb;
    if (part === TankPart.Turret) return scaledRgb(look.wreckRgb, WRECK_TURRET_FACTOR);
    return (x * EMBER_X_WEIGHT + y * EMBER_Y_WEIGHT + direction) % EMBER_SPACING === EMBER_REMAINDER ? look.wreckEmberRgb : look.wreckRgb;
}

function isScorched(x: number, y: number): boolean {
    return Math.hypot(x - CENTRE_PIXEL, y - CENTRE_PIXEL) <= SCORCH_RADIUS_PIXELS;
}

export class TankImages extends Resource {
    private readonly _parts = Array.from({length: DIRECTIONS}, (_, direction) => tankPartsFacing(direction));
    private readonly _byTint = new Map<number, SpriteImage[]>();
    private _wrecks: SpriteImage[] = [];
    private _flashes: SpriteImage[] = [];
    private _look: LookConfig | undefined;

    public use(look: LookConfig): void {
        if (look === this._look) return;
        this._look = look;
        this._byTint.clear();
        this._wrecks = Array.from({length: DIRECTIONS}, (_, direction) => this.drawn(direction, (part, x, y) => wreckRgb(part, x, y, direction, look), look));
        this._flashes = Array.from({length: DIRECTIONS}, (_, direction) => this.drawn(direction, () => WHITE_RGB));
    }

    public facing(direction: number, tint: number): SpriteImage {
        let images = this._byTint.get(tint);
        if (images === undefined) {
            const look = this._look!;
            images = Array.from({length: DIRECTIONS}, (_, facing) => this.drawn(facing, part => partRgb(part, tint, look)));
            this._byTint.set(tint, images);
        }
        return images[direction];
    }

    public wreck(direction: number): SpriteImage {
        return this._wrecks[direction];
    }

    public flash(direction: number): SpriteImage {
        return this._flashes[direction];
    }

    private drawn(direction: number, rgbOf: (part: TankPart, x: number, y: number) => number, scorchLookOrNone?: LookConfig): SpriteImage {
        const canvas = new PixelCanvas(TANK_IMAGE_PIXELS, TANK_IMAGE_PIXELS), parts = this._parts[direction];
        for (let y = 0; y < TANK_IMAGE_PIXELS; y++) {
            for (let x = 0; x < TANK_IMAGE_PIXELS; x++) {
                const part = parts[y * TANK_IMAGE_PIXELS + x];
                if (part !== TankPart.None) canvas.paint(x, y, rgbOf(part, x, y));
                else if (scorchLookOrNone !== undefined && isScorched(x, y)) canvas.paint(x, y, scorchLookOrNone.scorchRgb, scorchLookOrNone.scorchOpacity);
            }
        }
        return canvas.toImage();
    }
}
