import type {GpuDevice} from "./gpuTypes";
import type {GpuToneMapping} from "./gpuPostProcessSettings";
import {HDR_SCENE_FORMAT, OVERRIDE_ENABLED} from "./gpuSceneOutput";
import {evictStale} from "./gpuStaleEntries";
import type {FrameStamped} from "./gpuStaleEntries";
import {
    BLOOM_DOWNSAMPLE_ENTRY_POINT,
    BLOOM_PREFILTER_OVERRIDE,
    BLOOM_UPSAMPLE_ENTRY_POINT,
    COMPOSITE_ENTRY_POINT,
    ENCODE_SRGB_OUTPUT_OVERRIDE,
    FULL_SCREEN_VERTEX_ENTRY_POINT,
    POST_PROCESS_SHADER_NAME,
    POST_PROCESS_WGSL,
    TONE_MAPPING_OVERRIDE,
    toneMappingIdOf,
} from "./shaders/postProcessShader";

export const BLOOM_PREFILTER_PIPELINE_LABEL = "bloom prefilter";
export const BLOOM_DOWNSAMPLE_PIPELINE_LABEL = "bloom downsample";
export const BLOOM_UPSAMPLE_PIPELINE_LABEL = "bloom upsample";
export const COMPOSITE_PIPELINE_LABEL = "post composite";
const SRGB_FORMAT_SUFFIX = "-srgb";
const OVERRIDE_DISABLED = 0;

const ADDITIVE_BLENDING: GPUBlendState = {
    color: {srcFactor: "one", dstFactor: "one", operation: "add"},
    alpha: {srcFactor: "one", dstFactor: "one", operation: "add"},
};

export type GpuPostProcessPipelineDevice = Pick<GpuDevice, "createShaderModule" | "createRenderPipeline">;

interface CachedPipeline extends FrameStamped {
    readonly pipeline: GPURenderPipeline;
}

export function canvasEncodesSrgb(format: GPUTextureFormat): boolean {
    return format.endsWith(SRGB_FORMAT_SUFFIX);
}

function usedPipeline<K>(pipelines: ReadonlyMap<K, CachedPipeline>, key: K, frame: number): GPURenderPipeline | undefined {
    const entry = pipelines.get(key);
    if (entry !== undefined) entry.lastUsedFrame = frame;
    return entry?.pipeline;
}

export class GpuPostProcessPipelineCache {
    private module: GPUShaderModule | undefined;
    private readonly bloom = new Map<string, CachedPipeline>();
    private readonly composites = new Map<GPUTextureFormat, Map<GpuToneMapping, CachedPipeline>>();

    public constructor(
        private readonly device: GpuPostProcessPipelineDevice,
        private readonly bloomLayout: GPUPipelineLayout,
        private readonly compositeLayout: GPUPipelineLayout,
    ) {
    }

    public get size(): number {
        let size = this.bloom.size;
        for (const byToneMapping of this.composites.values()) size += byToneMapping.size;
        return size;
    }

    public prefilterPipeline(frame: number): GPURenderPipeline {
        const label = BLOOM_PREFILTER_PIPELINE_LABEL;
        return usedPipeline(this.bloom, label, frame)
            ?? this.create(this.bloom, label, this.bloomDescriptor(label, BLOOM_DOWNSAMPLE_ENTRY_POINT, {[BLOOM_PREFILTER_OVERRIDE]: OVERRIDE_ENABLED}, undefined), frame);
    }

    public downsamplePipeline(frame: number): GPURenderPipeline {
        const label = BLOOM_DOWNSAMPLE_PIPELINE_LABEL;
        return usedPipeline(this.bloom, label, frame)
            ?? this.create(this.bloom, label, this.bloomDescriptor(label, BLOOM_DOWNSAMPLE_ENTRY_POINT, {[BLOOM_PREFILTER_OVERRIDE]: OVERRIDE_DISABLED}, undefined), frame);
    }

    public upsamplePipeline(frame: number): GPURenderPipeline {
        const label = BLOOM_UPSAMPLE_PIPELINE_LABEL;
        return usedPipeline(this.bloom, label, frame)
            ?? this.create(this.bloom, label, this.bloomDescriptor(label, BLOOM_UPSAMPLE_ENTRY_POINT, undefined, ADDITIVE_BLENDING), frame);
    }

    public compositePipeline(toneMapping: GpuToneMapping, format: GPUTextureFormat, frame: number): GPURenderPipeline {
        let byToneMapping = this.composites.get(format);
        if (byToneMapping === undefined) this.composites.set(format, byToneMapping = new Map());
        return usedPipeline(byToneMapping, toneMapping, frame) ?? this.create(byToneMapping, toneMapping, this.compositeDescriptor(toneMapping, format), frame);
    }

    public evictUnused(frame: number, maxUnusedFrames: number): void {
        evictStale(this.bloom, frame, maxUnusedFrames);
        for (const byToneMapping of this.composites.values()) evictStale(byToneMapping, frame, maxUnusedFrames);
    }

    private create<K>(pipelines: Map<K, CachedPipeline>, key: K, descriptor: GPURenderPipelineDescriptor, frame: number): GPURenderPipeline {
        const pipeline = this.device.createRenderPipeline(descriptor);
        pipelines.set(key, {pipeline, lastUsedFrame: frame});
        return pipeline;
    }

    private shaderModule(): GPUShaderModule {
        return this.module ??= this.device.createShaderModule({label: POST_PROCESS_SHADER_NAME, code: POST_PROCESS_WGSL});
    }

    private bloomDescriptor(
        label: string, entryPoint: string, constants: Record<string, number> | undefined, blend: GPUBlendState | undefined,
    ): GPURenderPipelineDescriptor {
        const module = this.shaderModule();
        return {
            label,
            layout: this.bloomLayout,
            vertex: {module, entryPoint: FULL_SCREEN_VERTEX_ENTRY_POINT},
            fragment: {module, entryPoint, targets: [{format: HDR_SCENE_FORMAT, blend}], ...(constants === undefined ? {} : {constants})},
            primitive: {topology: "triangle-list"},
        };
    }

    private compositeDescriptor(toneMapping: GpuToneMapping, format: GPUTextureFormat): GPURenderPipelineDescriptor {
        const module = this.shaderModule();
        return {
            label: `${COMPOSITE_PIPELINE_LABEL}|${toneMapping}|${format}`,
            layout: this.compositeLayout,
            vertex: {module, entryPoint: FULL_SCREEN_VERTEX_ENTRY_POINT},
            fragment: {
                module,
                entryPoint: COMPOSITE_ENTRY_POINT,
                targets: [{format}],
                constants: {
                    [TONE_MAPPING_OVERRIDE]: toneMappingIdOf(toneMapping),
                    [ENCODE_SRGB_OUTPUT_OVERRIDE]: canvasEncodesSrgb(format) ? OVERRIDE_DISABLED : OVERRIDE_ENABLED,
                },
            },
            primitive: {topology: "triangle-list"},
        };
    }
}
