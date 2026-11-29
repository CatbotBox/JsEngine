import {Component} from "../core/component";
import type {F32Backed} from "../core/componentType";
import type {Entity} from "../core/entity";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {LocalToWorld} from "../translation/localToWorld";

export const CAPSULE_RADIUS = 0, CAPSULE_HALF_HEIGHT = 1;

const DEFAULT_RADIUS_UNITS = 0.5;
const DEFAULT_HALF_HEIGHT_UNITS = 0.5;

export class CapsuleCollider extends Component implements F32Backed {
    static readonly f32Width = 2;

    private _values: Float32Array = new Float32Array(CapsuleCollider.f32Width);

    public constructor(radiusUnits: number = DEFAULT_RADIUS_UNITS, halfHeightUnits: number = DEFAULT_HALF_HEIGHT_UNITS) {
        super();
        this.radiusUnits = radiusUnits;
        this.halfHeightUnits = halfHeightUnits;
    }

    public get radiusUnits(): number {
        return this._values[CAPSULE_RADIUS];
    }

    public set radiusUnits(value: number) {
        this._values[CAPSULE_RADIUS] = value;
    }

    public get halfHeightUnits(): number {
        return this._values[CAPSULE_HALF_HEIGHT];
    }

    public set halfHeightUnits(value: number) {
        this._values[CAPSULE_HALF_HEIGHT] = value;
    }

    public setup(entity: Entity, entityManager: EntityWriteOptions): void {
        entityManager.addComponent(entity, new LocalToWorld());
    }

    writeF32(dst: Float32Array, offset: number): void {
        dst.set(this._values, offset);
    }

    bindF32(rowView: Float32Array): void {
        this._values = rowView;
    }

    detachF32(): void {
        const own = new Float32Array(CapsuleCollider.f32Width);
        own.set(this._values);
        this._values = own;
    }
}
