import {System} from "../../../engine/core";
import type {RenderPassKind} from "../../../engine/rendering/renderPasses";
import {Camera} from "../../../engine/rendering/camera";
import {CellGrid} from "../cellGrid";
import {LocalToWorld} from "../../../engine/translation";
import {ScreenSize} from "../../../engine/rendering/screenSize";
import {RenderCameraOverride, renderCameraComponents, renderTargetDrawsWorld} from "../../../engine/rendering/renderCameraOverride";
import {TextSprite} from "../../../engine/rendering/textSprite";
import {CellRenderSystemGroup} from "../cellRenderSystemGroup";
import {TextSpriteBoundsSystem} from "../../../engine/rendering/textSpriteBoundsSystem";
import {WorldSpaceRenderBounds} from "../../../engine/rendering/worldSpaceRenderBounds";
import {Vec} from "../../../engine/math/types/vec";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH, WorldViewRect, worldViewRectInto} from "../../../engine/rendering/screenUnits";
import {AABB_STRIDE, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z} from "../../../engine/datatypes/aabb";
import {MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_Z} from "../../../engine/math/mat4Layout";
import {UiCellPassSystem} from "../uiCellPassSystem";
import type {SystemCtor} from "../../../engine/core/system";

const CAMERA_SPEC = {camera: Camera, screenSize: ScreenSize, localToWorld: LocalToWorld};
const CAMERA_DEPTH_EXTENT = 1000;

export class TextSpriteCellPassSystem extends System {
    public static readonly renderPass: RenderPassKind = "worldText";

    private _cameraQuery = this.createEntityQuery([Camera, ScreenSize, LocalToWorld]);
    private _objectQuery = this.createEntityQuery([TextSprite, WorldSpaceRenderBounds])

    private _boundsToken = WorldSpaceRenderBounds.type();
    private _imageToken = TextSprite.type();
    private _localToWorldToken = LocalToWorld.type();

    private _view = new WorldViewRect();

    override systemGroup() {
        return CellRenderSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiCellPassSystem];
    }

    protected onCreate() {
        this.requireQueryOrResourceForUpdate(this._cameraQuery, RenderCameraOverride)
        this.requireAnyForUpdate(this._objectQuery)

        this.world.ensureSystemExists(TextSpriteBoundsSystem)
    }

    onUpdate() {
        if (!renderTargetDrawsWorld(this.world)) return;
        const dualScreenBuffer = this.world.resources.tryGet(CellGrid);
        if (!dualScreenBuffer) return;
        const screenBuffer = dualScreenBuffer.screenBuffer;

        const cameraEntity = renderCameraComponents(this.world, this._cameraQuery, CAMERA_SPEC);
        if (cameraEntity === undefined) return;

        const position = cameraEntity.localToWorld.position;
        const screenSize = cameraEntity.screenSize;
        const view = worldViewRectInto(this._view, Vec.x(position), Vec.y(position), screenSize.x, screenSize.y);
        const camXMin = view.xMin, camXMax = view.xMax;
        const camYMin = view.yMin, camYMax = view.yMax;
        const camZMin = -CAMERA_DEPTH_EXTENT, camZMax = CAMERA_DEPTH_EXTENT;

        for (const arch of this._objectQuery.archetypes) {
            const boundsCol = arch.getColumn(this._boundsToken);
            const imageCol = arch.getColumn(this._imageToken);
            if (boundsCol === undefined || imageCol === undefined) continue;
            const wb = boundsCol.f32Data;
            if (wb === undefined) continue;

            const l2w = arch.getColumn(this._localToWorldToken)?.f32Data;

            const n = arch.enabledEntityCount;
            for (let row = 0; row < n; row++) {
                const b = row * AABB_STRIDE;
                const xMin = wb[b + AABB_MIN_X], yMin = wb[b + AABB_MIN_Y];
                if (wb[b + AABB_MAX_X] < camXMin || xMin > camXMax) continue;
                if (wb[b + AABB_MAX_Y] < camYMin || yMin > camYMax) continue;
                if (wb[b + AABB_MAX_Z] < camZMin || wb[b + AABB_MIN_Z] > camZMax) continue;

                screenBuffer.blit(
                    imageCol.get(row) as TextSprite,
                    Math.floor(xMin - camXMin),
                    Math.floor((yMin - camYMin) / SCREEN_UNIT_HEIGHT_PER_WIDTH),
                    l2w !== undefined ? l2w[(row << MAT4_FLOATS_SHIFT) + MAT4_TRANSLATION_Z] : 0,
                );
            }
        }
    }
}
