import type {System, SystemCtor} from "../../engine/core/system";
import {TextSpriteFramebufferPassSystem} from "./textSpriteFramebufferPassSystem";
import {UiPixelPassSystem} from "./uiPixelPassSystem";

export class TextSpritePixelPassSystem extends TextSpriteFramebufferPassSystem {
    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiPixelPassSystem];
    }
}
