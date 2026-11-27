import {Entity, EntityCommandBuffer} from "../core";
import {ComponentLookup} from "../core/entityArchetype";
import type {WorldSource} from "../core/worldSource";
import {ParentTransform} from "./parent";
import {LocalPosition} from "./localPosition";
import {LocalRotation} from "./localRotation";
import {LocalScale} from "./localScale";
import {LocalToWorld} from "./localToWorld";
import {ReadonlyVec3, ReadonlyVec4, Vec, Vec3, Vec4} from "../math/types/vec";

const READ_ONLY = true;
const IDENTITY_ROTATION: ReadonlyVec4 = Vec.alloc4(0, 0, 0, 1);
const UNIT_SCALE: ReadonlyVec3 = Vec.alloc3(1, 1, 1);

export class RootDetacher {
    private readonly _parentTransformLookup: ComponentLookup<ParentTransform>;
    private readonly _positionLookup: ComponentLookup<LocalPosition>;
    private readonly _rotationLookup: ComponentLookup<LocalRotation>;
    private readonly _scaleLookup: ComponentLookup<LocalScale>;
    private readonly _worldTransform = new LocalToWorld();
    private readonly _worldRotation: Vec4 = Vec4.alloc();
    private readonly _worldScale: Vec3 = Vec3.alloc();

    public constructor(source: WorldSource) {
        this._parentTransformLookup = new ComponentLookup(source, ParentTransform);
        this._positionLookup = new ComponentLookup(source, LocalPosition);
        this._rotationLookup = new ComponentLookup(source, LocalRotation);
        this._scaleLookup = new ComponentLookup(source, LocalScale);
    }

    public detachAsRoot(child: Entity, buffer: EntityCommandBuffer): void {
        buffer.removeComponent(child, ParentTransform);
        const parentTransform = this._parentTransformLookup.tryGetComponent(child, READ_ONLY);
        const position = this._positionLookup.tryGetComponent(child, READ_ONLY);
        if (parentTransform === undefined || position === undefined) return;
        const rotation = this._rotationLookup.tryGetComponent(child, READ_ONLY);
        const scale = this._scaleLookup.tryGetComponent(child, READ_ONLY);

        const worldTransform = this._worldTransform;
        LocalToWorld.fromTRS(worldTransform.matrix, position.xyz, rotation?.xyzw ?? IDENTITY_ROTATION, scale?.xyz ?? UNIT_SCALE);
        LocalToWorld.mul(parentTransform.transform, worldTransform.matrix, worldTransform.matrix);

        const worldPosition = new LocalPosition();
        worldPosition.xyz = worldTransform.position;
        buffer.setComponent(child, worldPosition);

        const worldRotation = worldTransform.rotationInto(this._worldRotation);
        if (rotation !== undefined || !Vec.equals(worldRotation, IDENTITY_ROTATION)) {
            const localRotation = new LocalRotation();
            localRotation.xyzw = worldRotation;
            buffer.setComponent(child, localRotation);
        }

        const worldScale = worldTransform.decomposeScaleInto(this._worldScale);
        if (scale !== undefined || !Vec.equals(worldScale, UNIT_SCALE)) {
            const localScale = new LocalScale();
            localScale.xyz = worldScale;
            buffer.setComponent(child, localScale);
        }
    }
}
