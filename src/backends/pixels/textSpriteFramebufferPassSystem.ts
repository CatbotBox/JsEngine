import {FlatObjectPassSystem} from "../../engine/rendering/flatObjectPassSystem";
import type {RenderPassKind} from "../../engine/rendering/renderPasses";
import {renderTargetDrawsWorld} from "../../engine/rendering/renderCameraOverride";
import {TextSprite} from "../../engine/rendering/textSprite";
import {TextSpriteBoundsSystem} from "../../engine/rendering/textSpriteBoundsSystem";
import {PixelFramebuffer} from "./pixelFramebuffer";
import {PixelRenderSystemGroup} from "./pixelRenderSystemGroup";
import {PixelTextRasterizer} from "./pixelTextRasterizer";

export class TextSpriteFramebufferPassSystem extends FlatObjectPassSystem<TextSprite> {
    public static readonly renderPass: RenderPassKind = "worldText";

    private readonly _text = new PixelTextRasterizer();
    private _framebuffer!: PixelFramebuffer;

    public constructor() {
        super(TextSprite, TextSpriteBoundsSystem);
    }

    override systemGroup() {
        return PixelRenderSystemGroup;
    }

    onUpdate() {
        if (!renderTargetDrawsWorld(this.world)) return;
        const framebuffer = this.world.resources.tryGet(PixelFramebuffer);
        if (!framebuffer) return;
        const view = this.cameraViewOrUndefined();
        if (view === undefined) return;
        this._framebuffer = framebuffer;
        this.drawObjectsIn(view);
    }

    protected override drawObject(text: TextSprite, xFromViewLeft: number, yFromViewTop: number, depth: number): void {
        const unitPx = this._framebuffer.pixelsPerScreenUnitX;
        this._text.drawText(this._framebuffer, text, Math.floor(xFromViewLeft * unitPx), Math.floor(yFromViewTop * unitPx), depth);
    }
}
