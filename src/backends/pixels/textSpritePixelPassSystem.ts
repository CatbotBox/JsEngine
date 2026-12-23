import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import type {System, SystemCtor} from "../../engine/core/system";
import {TextSpriteFramebufferPassSystem} from "./textSpriteFramebufferPassSystem";
import {UiPixelPassSystem} from "./uiPixelPassSystem";

export class TextSpritePixelPassSystem extends TextSpriteFramebufferPassSystem {
    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiPixelPassSystem];
    }
}

export const PIXELS_WORLD_TEXT_PASSES: readonly RenderPassCtor[] = [TextSpritePixelPassSystem];
