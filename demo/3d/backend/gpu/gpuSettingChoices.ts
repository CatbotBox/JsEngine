import {LINEAR_TEXTURE_FILTERING, MULTISAMPLE_COUNT, NEAREST_TEXTURE_FILTERING, SINGLE_SAMPLE_COUNT} from "@jsengine/backends/gpu";
import type {GpuSampleCount, GpuTextureFiltering} from "@jsengine/backends/gpu";
import type {SupersamplePreset} from "../../generated/resources";

const SINGLE_SAMPLE_PER_PIXEL = 1;

export function otherTextureFiltering(filtering: GpuTextureFiltering): GpuTextureFiltering {
    return filtering === LINEAR_TEXTURE_FILTERING ? NEAREST_TEXTURE_FILTERING : LINEAR_TEXTURE_FILTERING;
}

export function sampleCountOf(preset: SupersamplePreset): GpuSampleCount {
    return preset.x * preset.y > SINGLE_SAMPLE_PER_PIXEL ? MULTISAMPLE_COUNT : SINGLE_SAMPLE_COUNT;
}
