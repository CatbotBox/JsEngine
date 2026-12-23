import {BeforeTranslationSystemGroup, NetworkRoles, NULL_ENTITY, Resource, System} from "../../core";
import type {Entity, SystemCtor, World} from "../../core";
import {Camera} from "../../rendering/camera";
import {CellsRenderBackend} from "../../rendering/renderBackend";
import {renderCameraEntity} from "../../rendering/renderCameraOverride";
import {ScreenSize} from "../../rendering/screenSize";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../rendering/screenUnits";
import {LocalPosition} from "../../translation/localPosition";

const NO_SHAKE = 0;
const FULL_SCALE = 1;
const ONE_STEP = 1;
const GOLDEN_ANGLE_RAD = 2.399963229728653;

export interface ShakeKick {
    readonly amplitudeUnits: number;
    readonly durationMs: number;
}

export class CameraShake extends Resource {
    public amplitudeUnits = NO_SHAKE;
    public durationMs = NO_SHAKE;
    public remainingMs = NO_SHAKE;

    public amplitudeNow(): number {
        return this.remainingMs > NO_SHAKE ? this.amplitudeUnits * this.remainingMs / this.durationMs : NO_SHAKE;
    }
}

export function shakeCamera(world: World, kick: ShakeKick, scale: number = FULL_SCALE): void {
    const shake = world.resources.getOrCreate(CameraShake), amplitudeUnits = kick.amplitudeUnits * scale;
    if (kick.durationMs <= NO_SHAKE || amplitudeUnits <= NO_SHAKE || amplitudeUnits < shake.amplitudeNow()) return;
    shake.amplitudeUnits = amplitudeUnits;
    shake.durationMs = shake.remainingMs = kick.durationMs;
}

export class CameraShakeSystem extends System {
    private readonly _cameras = this.createEntityQuery([Camera, ScreenSize]);
    private _steps = NO_SHAKE;
    private _appliedX = NO_SHAKE;
    private _appliedY = NO_SHAKE;
    private _shakenCamera: Entity = NULL_ENTITY;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(CameraShake);
    }

    onUpdate(): void {
        const shake = this.world.resources.get(CameraShake);
        shake.remainingMs = Math.max(NO_SHAKE, shake.remainingMs - this.world.time.deltaTimeMs);
        const amplitude = shake.amplitudeNow();
        this._steps = amplitude > NO_SHAKE ? this._steps + ONE_STEP : NO_SHAKE;
        const angle = this._steps * GOLDEN_ANGLE_RAD, x = amplitude * Math.cos(angle), y = amplitude * Math.sin(angle);
        this.followDrawnCamera();
        if (this.world.resources.tryGet(CellsRenderBackend) === undefined) this.offsetCamera(x, y);
        else this.offsetCamera(Math.round(x), Math.round(y / SCREEN_UNIT_HEIGHT_PER_WIDTH) * SCREEN_UNIT_HEIGHT_PER_WIDTH);
    }

    private followDrawnCamera(): void {
        const drawn = renderCameraEntity(this.world, this._cameras) ?? NULL_ENTITY;
        if (drawn === this._shakenCamera) return;
        this.offsetCamera(NO_SHAKE, NO_SHAKE);
        this._shakenCamera = drawn;
        this._appliedX = this._appliedY = NO_SHAKE;
    }

    private offsetCamera(x: number, y: number): void {
        if (x === this._appliedX && y === this._appliedY) return;
        const position = this.entityManager.getComponent<LocalPosition>(this._shakenCamera, LocalPosition);
        if (position === undefined) return;
        position.x += x - this._appliedX;
        position.y += y - this._appliedY;
        this._appliedX = x;
        this._appliedY = y;
    }
}

export const CAMERA_SHAKE_SYSTEMS: readonly SystemCtor<System>[] = [CameraShakeSystem];
