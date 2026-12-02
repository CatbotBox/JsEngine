import type {RenderPassCtor} from "../../../engine/rendering/renderPasses";
import {GpuSpritePassSystem} from "./gpuSpritePassSystem";

export const GPU_SPRITE_PASSES: readonly RenderPassCtor[] = [GpuSpritePassSystem];
