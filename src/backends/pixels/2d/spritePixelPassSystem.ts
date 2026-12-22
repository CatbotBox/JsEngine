import type {System, SystemCtor} from "../../../engine/core/system";
import {FlatObjectPassSystem} from "../../../engine/rendering/flatObjectPassSystem";
import type {RenderPassCtor, RenderPassKind} from "../../../engine/rendering/renderPasses";
import {renderTargetDrawsWorld} from "../../../engine/rendering/renderCameraOverride";
import {Sprite} from "../../../engine/rendering/2d/sprite";
import {SpriteBoundsSystem} from "../../../engine/rendering/2d/spriteBoundsSystem";
import {PixelFramebuffer} from "../pixelFramebuffer";
import {PixelRenderSystemGroup} from "../pixelRenderSystemGroup";
import {UiPixelPassSystem} from "../uiPixelPassSystem";
import {SpritePixelPassSettings} from "./spritePixelPassSettings";
import {SpritePixelRasterizer, spritePixelsToPx} from "./spritePixelRasterizer";

const NO_UNIT_YET = 0;

export class SpritePixelPassSystem extends FlatObjectPassSystem<Sprite> {
    public static readonly renderPass: RenderPassKind = "sprites";

    private readonly _rasterizer = new SpritePixelRasterizer();
    private _unitPx = NO_UNIT_YET;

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

        this._unitPx = framebuffer.pixelsPerScreenUnitX;
        this._rasterizer.beginFrame(framebuffer, this.world.resources.get(SpritePixelPassSettings).toRasterizerConfig());
        this.drawObjectsIn(view);
    }

    protected override drawObject({image, tint, opacity}: Sprite, xFromViewLeft: number, yFromViewTop: number, depth: number): void {
        if (image === undefined) return;
        const unitPx = this._unitPx;
        this._rasterizer.blitSprite(
            image,
            Math.floor(xFromViewLeft * unitPx),
            Math.floor(yFromViewTop * unitPx),
            spritePixelsToPx(image.sizeX, unitPx),
            spritePixelsToPx(image.sizeY, unitPx),
            depth,
            tint,
            opacity,
        );
    }
}

export const PIXELS_SPRITE_PASSES: readonly RenderPassCtor[] = [SpritePixelPassSystem];
