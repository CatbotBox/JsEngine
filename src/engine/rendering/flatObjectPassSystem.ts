import {System} from "../core";
import type {Component, ComponentCtor} from "../core";
import type {SystemCtor} from "../core/system";
import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../datatypes/aabb";
import {MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "../math/mat4Layout";
import {ComponentType} from "../core/componentType";
import {Vec} from "../math/types/vec";
import {LocalToWorld} from "../translation";
import {SpriteCrowd} from "./2d/spriteCrowd";
import {depthWithFoot, SpriteFoot} from "./2d/spriteFoot";
import {Camera} from "./camera";
import {RenderCameraOverride, renderCameraComponents} from "./renderCameraOverride";
import {ScreenSize} from "./screenSize";
import {WorldViewRect, worldViewRectInto} from "./screenUnits";
import {WorldSpaceRenderBounds} from "./worldSpaceRenderBounds";

const CAMERA_SPEC = {camera: Camera, screenSize: ScreenSize, localToWorld: LocalToWorld};
const DEPTH_EXTENT = 1000;
const UNTRANSLATED_DEPTH = 0;

export abstract class FlatObjectPassSystem<T extends Component> extends System {
    private readonly _cameraQuery = this.createEntityQuery([Camera, ScreenSize, LocalToWorld]);
    private readonly _objectQuery;
    private readonly _objectToken;
    private readonly _boundsToken = WorldSpaceRenderBounds.type();
    private readonly _localToWorldToken = LocalToWorld.type();
    private readonly _footToken = SpriteFoot.type();
    private readonly _view = new WorldViewRect();
    private readonly _access;

    protected constructor(objectType: ComponentCtor<T>, private readonly boundsSystem: SystemCtor<System>) {
        super();
        this._objectQuery = this.createEntityQuery([objectType, WorldSpaceRenderBounds]);
        this._objectToken = ComponentType.of(objectType);
        this._access = {read: {object: this._objectToken, bounds: this._boundsToken}, optional: {localToWorld: this._localToWorldToken, foot: this._footToken}};
    }

    protected onCreate(): void {
        this.requireQueryOrResourceForUpdate(this._cameraQuery, RenderCameraOverride);
        this.requireQueryOrResourceForUpdate(this._objectQuery, SpriteCrowd);
        this.world.ensureSystemExists(this.boundsSystem);
    }

    public abstract drawObject(object: T, xFromViewLeft: number, yFromViewTop: number, depth: number): void;

    protected cameraViewOrUndefined(): WorldViewRect | undefined {
        const camera = renderCameraComponents(this.world, this._cameraQuery, CAMERA_SPEC);
        if (camera === undefined) return undefined;
        const position = camera.localToWorld.position, screenSize = camera.screenSize;
        return worldViewRectInto(this._view, Vec.x(position), Vec.y(position), screenSize.x, screenSize.y);
    }

    protected drawObjectsIn(view: WorldViewRect): void {
        this._objectQuery.noteAccess(this._access);
        const {xMin: viewLeft, xMax: viewRight, yMin: viewTop, yMax: viewBottom} = view;
        for (const arch of this._objectQuery.archetypes) {
            const bounds = arch.getColumn(this._boundsToken)?.f32Data;
            const objects = arch.getColumn(this._objectToken);
            if (bounds === undefined || objects === undefined) continue;
            const localToWorld = arch.getColumn(this._localToWorldToken)?.f32Data, feet = arch.getColumn(this._footToken);

            const count = arch.enabledEntityCount;
            for (let row = 0; row < count; row++) {
                const b = row * AABB_STRIDE;
                const left = bounds[b + AABB_MIN_X], top = bounds[b + AABB_MIN_Y];
                if (bounds[b + AABB_MAX_X] < viewLeft || left > viewRight) continue;
                if (bounds[b + AABB_MAX_Y] < viewTop || top > viewBottom) continue;
                if (bounds[b + AABB_MAX_Z] < -DEPTH_EXTENT || bounds[b + AABB_MIN_Z] > DEPTH_EXTENT) continue;
                const matrix = row << MAT4_FLOATS_SHIFT, depth = localToWorld === undefined ? UNTRANSLATED_DEPTH : localToWorld[matrix + MAT4_TRANSLATION_Z];
                this.drawObject(objects.get(row) as T, left - viewLeft, top - viewTop, feet === undefined || localToWorld === undefined ? depth
                    : depthWithFoot(depth, localToWorld[matrix + MAT4_TRANSLATION_X] - viewLeft, localToWorld[matrix + MAT4_TRANSLATION_Y] + (feet.get(row) as SpriteFoot).belowUnits - viewTop, view.widthUnits, view.heightUnits));
            }
        }
    }
}
