import {BeforeTranslationSystemGroup, NetworkRoles, NULL_ENTITY, Resource, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Camera, CellsRenderBackend, SCREEN_UNIT_HEIGHT_PER_WIDTH} from "@jsengine/engine/rendering";
import {LocalPosition} from "@jsengine/engine/translation";
import type {ShakeConfig} from "../../generated/config";
import {TankEventsSystem} from "./tankEventsSystem";

const NO_SHAKE = 0;
const GOLDEN_ANGLE_RAD = 2.399963229728653;
const CAMERA_ROWS = {write: {position: LocalPosition}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class CameraShake extends Resource {
    public amplitudeUnits = NO_SHAKE;
    public durationMs = NO_SHAKE;
    public remainingMs = NO_SHAKE;

    public start(kick: ShakeConfig, scale: number): void {
        const amplitudeUnits = kick.amplitudeUnits * scale;
        if (kick.durationMs <= NO_SHAKE || amplitudeUnits <= NO_SHAKE || amplitudeUnits < this.amplitudeNow()) return;
        this.amplitudeUnits = amplitudeUnits;
        this.durationMs = this.remainingMs = kick.durationMs;
    }

    public amplitudeNow(): number {
        return this.remainingMs > NO_SHAKE ? this.amplitudeUnits * this.remainingMs / this.durationMs : NO_SHAKE;
    }
}

export class CameraShakeSystem extends System {
    private _cameras = this.createEntityQuery([Camera, LocalPosition]);
    private _steps = 0;
    private _appliedX = NO_SHAKE;
    private _appliedY = NO_SHAKE;
    private _shakenCamera: Entity = NULL_ENTITY;
    private _x = NO_SHAKE;
    private _y = NO_SHAKE;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TankEventsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(CameraShake);
    }

    onUpdate(): void {
        const shake = this.world.resources.get(CameraShake);
        shake.remainingMs = Math.max(NO_SHAKE, shake.remainingMs - this.world.time.deltaTimeMs);
        const amplitude = shake.amplitudeNow();
        this._steps = amplitude > NO_SHAKE ? this._steps + 1 : NO_SHAKE;
        const angle = this._steps * GOLDEN_ANGLE_RAD;
        this._x = amplitude * Math.cos(angle);
        this._y = amplitude * Math.sin(angle);
        if (this.world.resources.tryGet(CellsRenderBackend) !== undefined) {
            this._x = Math.round(this._x);
            this._y = Math.round(this._y / SCREEN_UNIT_HEIGHT_PER_WIDTH) * SCREEN_UNIT_HEIGHT_PER_WIDTH;
        }
        if (this._x === this._appliedX && this._y === this._appliedY) return;
        this._cameras.stream(CAMERA_ROWS, WITH_ENTITIES).consume(({entity, position}) => {
            if (entity !== this._shakenCamera) {
                this._shakenCamera = entity;
                this._appliedX = this._appliedY = NO_SHAKE;
            }
            position.x += this._x - this._appliedX;
            position.y += this._y - this._appliedY;
        });
        this._appliedX = this._x;
        this._appliedY = this._y;
    }
}
