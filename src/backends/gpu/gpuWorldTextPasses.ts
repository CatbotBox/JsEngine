import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {TextSpriteFramebufferPassSystem} from "../pixels/textSpriteFramebufferPassSystem";

export const GPU_WORLD_TEXT_PASSES: readonly RenderPassCtor[] = [TextSpriteFramebufferPassSystem];
