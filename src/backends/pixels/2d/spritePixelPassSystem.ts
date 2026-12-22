import {System} from "../../../engine/core";
import type {RenderPassKind} from "../../../engine/rendering/renderPasses";
import {Camera} from "../../../engine/rendering/camera";
import {LocalToWorld} from "../../../engine/translation";
import {ScreenSize} from "../../../engine/rendering/screenSize";
import {RenderCameraOverride, renderCameraComponents, renderTargetDrawsWorld} from "../../../engine/rendering/renderCameraOverride";
import {Sprite} from "../../../engine/rendering/2d/sprite";
import {SpriteBoundsSystem} from "../../../engine/rendering/2d/spriteBoundsSystem";
import {WorldSpaceRenderBounds} from "../../../engine/rendering/worldSpaceRenderBounds";
import {Vec} from "../../../engine/math/types/vec";
import {WorldViewRect, worldViewRectInto} from "../../../engine/rendering/screenUnits";
import {AABB_STRIDE, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z} from "../../../engine/datatypes/aabb";
import {MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_Z} from "../../../engine/math/mat4Layout";
import {PixelFramebuffer} from "../pixelFramebuffer";
import {PixelRenderSystemGroup} from "../pixelRenderSystemGroup";
import {SpriteDrawList} from "./spriteDrawList";
import type {SpriteBlit} from "./spriteDrawList";
import {SpritePixelPassSettings} from "./spritePixelPassSettings";
import {SpritePixelRasterizer, spritePixelsToPx} from "./spritePixelRasterizer";
import {UiPixelPassSystem} from "../uiPixelPassSystem";
import type {SystemCtor} from "../../../engine/core/system";

const CAMERA_SPEC = {camera: Camera, screenSize: ScreenSize, localToWorld: LocalToWorld};
const CAMERA_DEPTH_EXTENT = 1000;
const NO_WALKS = 0;
const NOTHING_DRAWN = 0;
const UNTRANSLATED_DEPTH = 0;

export class SpritePixelPassSystem extends System {
    public static readonly renderPass: RenderPassKind = "sprites";

    private _cameraQuery = this.createEntityQuery([Camera, ScreenSize, LocalToWorld]);
    private _objectQuery = this.createEntityQuery([Sprite, WorldSpaceRenderBounds]);

    private _boundsToken = WorldSpaceRenderBounds.type();
    private _spriteToken = Sprite.type();
    private _localToWorldToken = LocalToWorld.type();

    private _rasterizer = new SpritePixelRasterizer();
    private _view = new WorldViewRect();
    private readonly _drawList = new SpriteDrawList();
    private _unitPx = 0;
    private readonly _blitSprite: SpriteBlit = (sprite, xPx, yPx, depth) => {
        const image = sprite.image, unitPx = this._unitPx;
        if (image === undefined) return;
        this._rasterizer.blitSprite(image, xPx, yPx, spritePixelsToPx(image.widthUnits, unitPx), spritePixelsToPx(image.heightUnits, unitPx), depth, sprite.tint, sprite.opacity);
    };

    private _spritesDrawn = NOTHING_DRAWN;
    private _statsWalk = NO_WALKS;

    public get spritesDrawn(): number {
        this.dropStaleStats();
        return this._spritesDrawn;
    }

    private dropStaleStats(): void {
        if (this._statsWalk !== this.groupWalkCount()) this._spritesDrawn = NOTHING_DRAWN;
    }

    private groupWalkCount(): number {
        return this.world.tryGetSystem(PixelRenderSystemGroup)?.walkCount ?? NO_WALKS;
    }

    override systemGroup() {
        return PixelRenderSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiPixelPassSystem];
    }

    protected onCreate() {
        this.requireResourceForUpdate(SpritePixelPassSettings);
        this.requireQueryOrResourceForUpdate(this._cameraQuery, RenderCameraOverride);
        this.requireAnyForUpdate(this._objectQuery);

        this.world.ensureSystemExists(SpriteBoundsSystem);
    }

    onUpdate() {
        this._spritesDrawn = NOTHING_DRAWN;
        this._statsWalk = this.groupWalkCount();
        if (!renderTargetDrawsWorld(this.world)) return;
        const framebuffer = this.world.resources.tryGet(PixelFramebuffer);
        if (!framebuffer) return;

        const settings = this.world.resources.get(SpritePixelPassSettings);
        const cameraEntity = renderCameraComponents(this.world, this._cameraQuery, CAMERA_SPEC);
        if (cameraEntity === undefined) return;

        const position = cameraEntity.localToWorld.position;
        const screenSize = cameraEntity.screenSize;
        const view = worldViewRectInto(this._view, Vec.x(position), Vec.y(position), screenSize.x, screenSize.y);
        const camXMin = view.xMin, camXMax = view.xMax;
        const camYMin = view.yMin, camYMax = view.yMax;
        const camZMin = -CAMERA_DEPTH_EXTENT, camZMax = CAMERA_DEPTH_EXTENT;
        const unitPx = framebuffer.pixelsPerScreenUnitX;

        const drawList = this._drawList;
        drawList.begin();

        for (const arch of this._objectQuery.archetypes) {
            const boundsCol = arch.getColumn(this._boundsToken);
            const spriteCol = arch.getColumn(this._spriteToken);
            if (boundsCol === undefined || spriteCol === undefined) continue;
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

                const sprite = spriteCol.get(row) as Sprite;
                const image = sprite.image;
                if (image === undefined) continue;

                this._spritesDrawn++;
                const depth = l2w !== undefined ? l2w[(row << MAT4_FLOATS_SHIFT) + MAT4_TRANSLATION_Z] : UNTRANSLATED_DEPTH;
                drawList.add(sprite, Math.floor((xMin - camXMin) * unitPx), Math.floor((yMin - camYMin) * unitPx), depth);
            }
        }
        this._unitPx = unitPx;
        this._rasterizer.beginFrame(framebuffer, settings.toRasterizerConfig());
        drawList.blitBackToFront(this._blitSprite);
    }
}
