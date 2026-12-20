import type {World} from "../../src/engine/core";
import {PixelFontGlyphSource} from "../../src/engine/rendering/text/pixelFontGlyphSource";
import type {GlyphSource} from "../../src/engine/rendering/text/glyphSource";
import {UiDrawList} from "../../src/engine/ui/node/uiDrawList";
import type {UiDrawPainter} from "../../src/engine/ui/node/uiDrawList";
import {UiLinesPainter} from "../../src/engine/ui/lines";
import {EditorAppProject} from "../../src/editor/app/scripts/editorAppProject";
import {PixelFramebuffer} from "../../src/backends/pixels/pixelFramebuffer";
import {selectedUiGlyphSource} from "../../src/backends/pixels/uiGlyphPlacement";
import {staysOnPixelsCpuOverlay, uiGpuBuilderForPixelsWorld} from "../../src/backends/gpu/testing/uiGpuFrameCapture";
import {UiGlyphAtlas} from "../../src/backends/gpu/ui/uiGlyphAtlas";
import {UiGpuInstanceBuilder} from "../../src/backends/gpu/ui/uiGpuInstanceBuilder";
import {UI_GPU_INSTANCE_WORDS, UI_GPU_KIND_AND_EDGES_WORD, UI_GPU_KIND_MASK, UI_GPU_LINE} from "../../src/backends/gpu/ui/uiGpuInstances";
import {formatMs, median} from "../_harness";

const ZOOM_OUT = -1, ZOOM_IN = 1;
const ZOOM_DIRECTIONS = [ZOOM_OUT, ZOOM_IN];
const NO_BYTES = 0;
const NO_REPAINTS = 0;
const NO_LINES = 0;
const BYTES_PER_KIBIBYTE = 1024;
const BYTES_PER_MEBIBYTE = 1024 * 1024;

interface GpuUiBuildSample {
    readonly ms: number;
    readonly addedGlyphs: number;
    readonly uploadedBytes: number;
    readonly painterRepaints: number;
}

function leavesLinesOnCpu(painterOrNone: UiDrawPainter | undefined): boolean {
    return staysOnPixelsCpuOverlay(painterOrNone) || painterOrNone instanceof UiLinesPainter;
}

function lineInstancesOf({instances}: UiGpuInstanceBuilder): number {
    let lines = NO_LINES;
    for (let index = 0; index < instances.count; index++) {
        if ((instances.words[index * UI_GPU_INSTANCE_WORDS + UI_GPU_KIND_AND_EDGES_WORD] & UI_GPU_KIND_MASK) === UI_GPU_LINE) lines++;
    }
    return lines;
}

class GpuUiBuildProbe {
    private readonly glyphs: GlyphSource;

    public constructor(private readonly world: World, public readonly builder: UiGpuInstanceBuilder = uiGpuBuilderForPixelsWorld()) {
        this.glyphs = selectedUiGlyphSource(world, new PixelFontGlyphSource());
    }

    public sample(): GpuUiBuildSample {
        const resources = this.world.resources, framebuffer = resources.get(PixelFramebuffer), atlas = this.builder.atlas, addedBefore = atlas.addedGlyphs;
        const painterTextures = this.builder.painterTextures, repaintsBefore = painterTextures.repaints;
        const startMs = performance.now();
        this.builder.build(resources.get(UiDrawList), framebuffer.widthPx, framebuffer.heightPx, framebuffer.pixelsPerScreenUnitX, this.glyphs);
        const uploadedBytes = atlas.takeUploads().reduce((sum, upload) => sum + upload.bytes.length, NO_BYTES);
        return {ms: performance.now() - startMs, addedGlyphs: atlas.addedGlyphs - addedBefore, uploadedBytes, painterRepaints: painterTextures.repaints - repaintsBefore};
    }
}

function steadyMedianMs(probe: GpuUiBuildProbe, frames: number): number {
    probe.sample();
    return median(Array.from({length: frames}, () => probe.sample().ms));
}

function linesStatsOf(world: World, frames: number): string {
    const withLines = new GpuUiBuildProbe(world), withoutLines = new GpuUiBuildProbe(world, new UiGpuInstanceBuilder(new UiGlyphAtlas(), leavesLinesOnCpu));
    const withLinesMs = steadyMedianMs(withLines, frames), withoutLinesMs = steadyMedianMs(withoutLines, frames);
    return `${lineInstancesOf(withLines.builder)} line instances, steady median ${formatMs(withLinesMs)} ms with lines and ${formatMs(withoutLinesMs)} ms without (lines ${formatMs(withLinesMs - withoutLinesMs)} ms)`;
}

function kibibytes(bytes: number): string {
    return `${(bytes / BYTES_PER_KIBIBYTE).toFixed(1)} KiB`;
}

export async function measureGpuUiBuild(world: World, frames: number, settle: () => Promise<void>): Promise<string> {
    const probe = new GpuUiBuildProbe(world), atlas = probe.builder.atlas;
    const first = probe.sample();
    const steady = Array.from({length: frames}, () => probe.sample());
    const lines = linesStatsOf(world, frames);
    const zoom = world.resources.getOrCreate(EditorAppProject).blueprints.canvas()!.zoom, startLevel = zoom.level;
    const zoomSteps: GpuUiBuildSample[] = [];
    for (const direction of ZOOM_DIRECTIONS) {
        while (zoom.canStep(direction)) {
            zoom.step(direction);
            await settle();
            zoomSteps.push(probe.sample());
        }
    }
    zoom.restore(startLevel);
    await settle();
    const steadyBytes = steady.reduce((sum, sample) => sum + sample.uploadedBytes, NO_BYTES);
    const steadyRepaints = steady.reduce((sum, sample) => sum + sample.painterRepaints, NO_REPAINTS);
    const zoomMs = zoomSteps.map(sample => sample.ms);
    return [
        `${"gpu UI build".padEnd(14)} first ${formatMs(first.ms)} ms (${first.addedGlyphs} glyphs, ${kibibytes(first.uploadedBytes)})  steady median ${formatMs(median(steady.map(sample => sample.ms)))} ms (${steadyBytes} bytes uploaded in ${frames} frames)`,
        `${"".padEnd(14)} ${zoomSteps.length} zoom steps median ${formatMs(median(zoomMs))} ms  max ${formatMs(Math.max(...zoomMs))} ms  `
            + `up to ${Math.max(...zoomSteps.map(sample => sample.addedGlyphs))} glyphs, ${kibibytes(Math.max(...zoomSteps.map(sample => sample.uploadedBytes)))} per step`,
        `${"".padEnd(14)} atlas ${atlas.glyphCount} glyphs, ${atlas.usedHeightPx} of ${atlas.sidePx} rows, ${(atlas.textureBytes / BYTES_PER_MEBIBYTE).toFixed(1)} MiB, ${atlas.evictions} evictions`,
        `${"".padEnd(14)} ${probe.builder.batches.count} draw calls, ${first.painterRepaints} painters painted first, ${steadyRepaints} painted again in ${frames} steady frames`,
        `${"".padEnd(14)} ${lines}`,
    ].join("\n  ");
}
