import {SRGB_ENCODED_LINEAR_LIMIT, SRGB_GAMMA, SRGB_LINEAR_LIMIT, SRGB_LINEAR_SLOPE, SRGB_OFFSET, SRGB_SCALE} from "../gpuColorSpace";
import {COLOR_SPACE_WGSL_TEMPLATE} from "./colorSpace.wgsl.generated";
import {fillWgslPlaceholders, wgslFloat} from "./wgsl";

export const COLOR_SPACE_WGSL = fillWgslPlaceholders(COLOR_SPACE_WGSL_TEMPLATE, {
    SRGB_ENCODED_LINEAR_LIMIT: wgslFloat(SRGB_ENCODED_LINEAR_LIMIT),
    SRGB_LINEAR_LIMIT: wgslFloat(SRGB_LINEAR_LIMIT),
    SRGB_LINEAR_SLOPE: wgslFloat(SRGB_LINEAR_SLOPE),
    SRGB_GAMMA: wgslFloat(SRGB_GAMMA),
    SRGB_OFFSET: wgslFloat(SRGB_OFFSET),
    SRGB_SCALE: wgslFloat(SRGB_SCALE),
});
