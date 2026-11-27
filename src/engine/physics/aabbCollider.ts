import {Component} from "../core/component";
import type {F32Backed} from "../core/componentType";
import type {Entity} from "../core/entity";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {LocalToWorld} from "../translation/localToWorld";

const HALF_X = 0, HALF_Y = 1, HALF_Z = 2;
const DEFAULT_HALF_EXTENT_UNITS = 0.5;

export class AABBCollider extends Component implements F32Backed {
    static readonly f32Width = 3;

    private _values: Float32Array = new Float32Array(AABBCollider.f32Width);

    public constructor(halfExtentX: number = DEFAULT_HALF_EXTENT_UNITS, halfExtentY: number = DEFAULT_HALF_EXTENT_UNITS, halfExtentZ: number = DEFAULT_HALF_EXTENT_UNITS) {
        super();
        this.halfExtentX = halfExtentX;
        this.halfExtentY = halfExtentY;
        this.halfExtentZ = halfExtentZ;
    }

    public get halfExtentX(): number {
        return this._values[HALF_X];
    }

    public set halfExtentX(value: number) {
        this._values[HALF_X] = value;
    }

    public get halfExtentY(): number {
        return this._values[HALF_Y];
    }

    public set halfExtentY(value: number) {
        this._values[HALF_Y] = value;
    }

    public get halfExtentZ(): number {
        return this._values[HALF_Z];
    }

    public set halfExtentZ(value: number) {
        this._values[HALF_Z] = value;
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
        const own = new Float32Array(AABBCollider.f32Width);
        own.set(this._values);
        this._values = own;
    }
}
