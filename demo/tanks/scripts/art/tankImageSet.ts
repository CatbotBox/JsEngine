import type {Color} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import type {TankModel} from "../../generated/resources";
import {DIRECTIONS} from "../directions";
import type {ArtCanvas} from "./artCanvas";
import {drawnFlash, drawnTank, drawnTankBody, drawnWreck, FINE_TREAD_PHASES, RECOIL_STEPS} from "./tankArt";
import type {TankRim} from "./tankArt";

const RECOIL_STATES = RECOIL_STEPS + 1;
const REST_IMAGES = DIRECTIONS * FINE_TREAD_PHASES;
const UNDAMAGED = 0;
const NO_RECOIL = 0;
const NO_BODY = -1;

export class TankImageSet {
    private readonly _images: (SpriteImage | undefined)[] = [];
    private readonly _wrecks: (SpriteImage | undefined)[] = [];
    private readonly _flashes: (SpriteImage | undefined)[] = [];
    private _warmed = 0;
    private _body: ArtCanvas | undefined;
    private _bodyIndex = NO_BODY;

    public constructor(public readonly model: TankModel, public readonly tint: Color, public readonly rim: TankRim, private readonly _pixelsPerUnit: number) {
    }

    public get isWarm(): boolean {
        return this._warmed === REST_IMAGES;
    }

    public matches(model: TankModel, tint: Color, rim: TankRim): boolean {
        return model === this.model && tint === this.tint && rim.rgb === this.rim.rgb && rim.glows === this.rim.glows && rim.bubble === this.rim.bubble;
    }

    public facing(direction: number, damage: number, recoilStep: number, treadPhase: number): SpriteImage {
        const bodyIndex = (damage * DIRECTIONS + direction) * RECOIL_STATES + recoilStep, index = bodyIndex * FINE_TREAD_PHASES + treadPhase, known = this._images[index];
        if (known !== undefined) return known;
        if (this._body === undefined || this._bodyIndex !== bodyIndex) {
            this._body = drawnTankBody(this.model, direction, this.tint, damage, recoilStep, this._pixelsPerUnit);
            this._bodyIndex = bodyIndex;
        }
        return this._images[index] = drawnTank(this.model, direction, this.tint, treadPhase, this._body, this.rim);
    }

    public wreck(direction: number): SpriteImage {
        return this._wrecks[direction] ??= drawnWreck(this.model, direction, this.tint, this._pixelsPerUnit);
    }

    public flash(direction: number): SpriteImage {
        return this._flashes[direction] ??= drawnFlash(this.model, direction, this.tint, this._pixelsPerUnit);
    }

    public warmNext(): void {
        const next = this._warmed++;
        this.facing(Math.floor(next / FINE_TREAD_PHASES), UNDAMAGED, NO_RECOIL, next % FINE_TREAD_PHASES);
        if (this.isWarm) this._body = undefined;
    }
}
