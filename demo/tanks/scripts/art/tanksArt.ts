import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import type {SpriteAnimation} from "@jsengine/engine/animation";
import {ParticleEffect} from "@jsengine/engine/particles";
import {Color} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import type {EffectLook, TankModel, TanksEffect} from "../../generated/resources";
import {CRATE_VARIANTS} from "../crateVariants";
import {arenaDrawing} from "./arenaArt";
import type {ArenaPlan} from "./arenaArt";
import {ArtScale} from "./artScale";
import {DECAL_VARIANTS, drawnScorch, drawnSplinterPile, drawnTreadMark, drawnWallMark} from "./decalArt";
import {drawnEffect, EFFECT_LOOKS, finerLayer} from "./effectArt";
import {drawnLogo, drawnPlate} from "./plateArt";
import type {PlateStyle} from "./plateArt";
import {drawnPopup} from "./popupArt";
import {drawnCrate, drawnPickup, drawnShell, PICKUP_FRAMES} from "./propArt";
import type {TankRim} from "./tankArt";
import {TankImageSet} from "./tankImageSet";

const FLASH_OPACITY = 0.45;
const POPUP_RGB = Color.hex("#ffc83c");
const NO_FLASH = 0;
const WOBBLE_UNITS = 0.3;
const SINGLE_IMAGE = 0;
const ARENA_STEPS_PER_FRAME = 2;

type Drawer = () => SpriteImage | undefined;

export class TanksArt extends Resource {
    private readonly _tanks: TankImageSet[] = [];
    private readonly _images = new Map<string, (SpriteImage | undefined)[]>();
    private readonly _arenas = new Map<string, SpriteImage>();
    private readonly _effectFrames = new Map<EffectLook, SpriteAnimation>();
    private readonly _effects = new Map<TanksEffect, ParticleEffect>();
    private _drawingArena: Generator<void, SpriteImage> | undefined;
    private _drawingKey = "";
    private _pixelsPerUnit = 0;
    private _uiPixelsPerUnit = 0;

    public get pixelsPerUnit(): number {
        return this._pixelsPerUnit;
    }

    public use(pixelsPerUnit: number, uiPixelsPerUnit: number): void {
        if (pixelsPerUnit === this._pixelsPerUnit) return;
        this._pixelsPerUnit = pixelsPerUnit;
        this._uiPixelsPerUnit = uiPixelsPerUnit;
        this._tanks.length = 0;
        this._images.clear();
        this._arenas.clear();
        this._effectFrames.clear();
        this._effects.clear();
        this._drawingArena = undefined;
    }

    public tank(model: TankModel, tint: Color, rim: TankRim): TankImageSet {
        for (const set of this._tanks) if (set.matches(model, tint, rim)) return set;
        const added = new TankImageSet(model, tint, rim, this._pixelsPerUnit);
        this._tanks.push(added);
        return added;
    }

    public warm(): void {
        const undrawn = EFFECT_LOOKS.find(look => !this._effectFrames.has(look));
        if (undrawn !== undefined) this.effectFrames(undrawn);
        else this._tanks.find(set => !set.isWarm)?.warmNext();
    }

    public arena(plan: ArenaPlan): SpriteImage | undefined {
        const key = `${plan.theme} ${plan.seed}`, known = this._arenas.get(key);
        if (known !== undefined) return known;
        if (this._drawingArena === undefined || this._drawingKey !== key) {
            this._drawingArena = arenaDrawing(plan, this._pixelsPerUnit);
            this._drawingKey = key;
        }
        for (let step = 0; step < ARENA_STEPS_PER_FRAME; step++) {
            const drawn = this._drawingArena.next();
            if (drawn.done !== true) continue;
            this._arenas.set(key, drawn.value);
            this._drawingArena = undefined;
            return drawn.value;
        }
        return undefined;
    }

    public crate(variant: number, damage: number, wobbleSide: number, flashing: boolean): SpriteImage {
        const kind = variant % CRATE_VARIANTS, side = Math.sign(wobbleSide);
        return this.cached(flashing ? "crateFlash" : "crate", (damage * CRATE_VARIANTS + kind) * 3 + side + 1, () => drawnCrate(kind, damage, side * WOBBLE_UNITS, flashing ? FLASH_OPACITY : NO_FLASH, this._pixelsPerUnit))!;
    }

    public shell(direction: number, radiusUnits: number, coreRgb: Color, glowRgb: Color): SpriteImage {
        return this.cached(`shell ${radiusUnits} ${glowRgb}`, direction, () => drawnShell(direction, radiusUnits, coreRgb, glowRgb, this._pixelsPerUnit))!;
    }

    public pickup(kind: number, tint: Color, frame: number): SpriteImage {
        return this.cached("pickup", kind * PICKUP_FRAMES + frame, () => drawnPickup(kind, tint, frame, this._pixelsPerUnit))!;
    }

    public effect(coarse: TanksEffect): ParticleEffect | undefined {
        const {effect, looks} = coarse;
        let fine = this._effects.get(coarse);
        if (fine !== undefined || effect === undefined) return fine;
        fine = Object.assign(new ParticleEffect(), effect, {layers: effect.layers.map((layer, index) => finerLayer(layer, looks[index], this.effectFrames(looks[index])))});
        this._effects.set(coarse, fine);
        return fine;
    }

    public popup(text: string): SpriteImage | undefined {
        return this.cached(`popup ${text}`, SINGLE_IMAGE, () => drawnPopup(text, POPUP_RGB, this._pixelsPerUnit));
    }

    public treadMark(direction: number): SpriteImage {
        return this.cached("treadMark", direction, () => drawnTreadMark(direction, this._pixelsPerUnit))!;
    }

    public scorch(variant: number): SpriteImage {
        return this.cached("scorch", variant % DECAL_VARIANTS, () => drawnScorch(variant % DECAL_VARIANTS, this._pixelsPerUnit))!;
    }

    public wallMark(variant: number): SpriteImage {
        return this.cached("wallMark", variant % DECAL_VARIANTS, () => drawnWallMark(variant % DECAL_VARIANTS, this._pixelsPerUnit))!;
    }

    public splinterPile(variant: number): SpriteImage {
        return this.cached("splinterPile", variant % DECAL_VARIANTS, () => drawnSplinterPile(variant % DECAL_VARIANTS, this._pixelsPerUnit))!;
    }

    public plate(style: PlateStyle, widthUnits: number, rows: number, accentRgb: Color): SpriteImage {
        return this.cached(`plate ${style} ${widthUnits} ${rows} ${accentRgb}`, SINGLE_IMAGE, () => drawnPlate(style, widthUnits, rows, accentRgb, this._uiPixelsPerUnit))!;
    }

    public logo(lines: readonly string[], rgb: Color): SpriteImage {
        return this.cached(`logo ${rgb}`, SINGLE_IMAGE, () => drawnLogo(lines, rgb, this._uiPixelsPerUnit))!;
    }

    private effectFrames(look: EffectLook): SpriteAnimation {
        let frames = this._effectFrames.get(look);
        if (frames === undefined) this._effectFrames.set(look, frames = drawnEffect(look, this._pixelsPerUnit));
        return frames;
    }

    private cached(kind: string, index: number, draw: Drawer): SpriteImage | undefined {
        let images = this._images.get(kind);
        if (images === undefined) {
            images = [];
            this._images.set(kind, images);
        }
        return images[index] ??= draw();
    }
}

export function fineArtOf(world: World): TanksArt | undefined {
    const scale = world.resources.getOrCreate(ArtScale);
    if (!scale.isFine) return undefined;
    const art = world.resources.getOrCreate(TanksArt);
    art.use(scale.pixelsPerUnit, scale.uiPixelsPerUnit);
    return art;
}
