import type {System, SystemCtor} from "../../../engine/core/system";
import {FlatObjectPassSystem} from "../../../engine/rendering/flatObjectPassSystem";
import type {RenderPassCtor, RenderPassKind} from "../../../engine/rendering/renderPasses";
import {renderTargetDrawsWorld} from "../../../engine/rendering/renderCameraOverride";
import {Sprite} from "../../../engine/rendering/2d/sprite";
import {SpriteCrowd} from "../../../engine/rendering/2d/spriteCrowd";
import type {CrowdSprite} from "../../../engine/rendering/2d/spriteCrowd";
import {SpriteBoundsSystem} from "../../../engine/rendering/2d/spriteBoundsSystem";
import {PixelFramebuffer} from "../pixelFramebuffer";
import {PixelRenderSystemGroup} from "../pixelRenderSystemGroup";
import {UiPixelPassSystem} from "../uiPixelPassSystem";
import {readyPicturesOf} from "./readyPictures";
import {SpriteDrawList} from "./spriteDrawList";
import type {SpriteBlit} from "./spriteDrawList";
import {SpritePixelPassSettings} from "./spritePixelPassSettings";
import {SpritePixelRasterizer, spritePixelsToPx} from "./spritePixelRasterizer";

const NO_UNIT_YET = 0;
const UNSCALED = 1;

export class SpritePixelPassSystem extends FlatObjectPassSystem<Sprite> {
    public static readonly renderPass: RenderPassKind = "sprites";

    private readonly _rasterizer = new SpritePixelRasterizer();
    private readonly _drawList = new SpriteDrawList();
    public unitPx = NO_UNIT_YET;
    private readonly _blitSprite: SpriteBlit = ({image, tint, opacity, scale = UNSCALED, widthPx, heightPx}, xPx, yPx, depth) => {
        const unitPx = this.unitPx;
        if (image !== undefined) this._rasterizer.blitSprite(image, xPx, yPx, widthPx ?? spritePixelsToPx(image.widthUnits * scale, unitPx), heightPx ?? spritePixelsToPx(image.heightUnits * scale, unitPx), depth, tint, opacity);
    };

    public constructor() {
        super(Sprite, SpriteBoundsSystem);
    }

    override systemGroup() {
        return PixelRenderSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiPixelPassSystem];
    }

    protected override onCreate() {
        this.requireResourceForUpdate(SpritePixelPassSettings);
        super.onCreate();
    }

    onUpdate() {
        if (!renderTargetDrawsWorld(this.world)) return;
        const framebuffer = this.world.resources.tryGet(PixelFramebuffer);
        if (!framebuffer) return;
        const view = this.cameraViewOrUndefined();
        if (view === undefined) return;

        this.unitPx = framebuffer.pixelsPerScreenUnitX;
        this._drawList.begin();
        this.drawObjectsIn(view);
        this.world.resources.tryGet(SpriteCrowd)?.paintInto(this, view);
        this._rasterizer.beginFrame(framebuffer, this.world.resources.get(SpritePixelPassSettings).toRasterizerConfig(), readyPicturesOf(this.world));
        this._drawList.blitBackToFront(this._blitSprite);
    }

    public override drawObject(sprite: CrowdSprite, xFromViewLeft: number, yFromViewTop: number, depth: number): void {
        const unitPx = this.unitPx;
        if (sprite.image !== undefined) this._drawList.add(sprite, Math.floor(xFromViewLeft * unitPx), Math.floor(yFromViewTop * unitPx), depth);
    }
}

export const PIXELS_SPRITE_PASSES: readonly RenderPassCtor[] = [SpritePixelPassSystem];
