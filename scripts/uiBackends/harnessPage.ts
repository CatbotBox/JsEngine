import {PixelDrawnTiles} from "../../src/backends/pixels/pixelDrawnTiles";
import {RGBA_BYTES_PER_PIXEL} from "../../src/backends/pixels/pixelFrame";
import type {PixelFrame} from "../../src/backends/pixels/pixelFrame";
import {PIXEL_RGB_BITS, pixelOfRgb} from "../../src/backends/pixels/pixelPacking";
import {GpuFrame} from "../../src/backends/gpu/gpuFrame";
import type {UiGlyphAtlasUploads, UiGlyphUpload} from "../../src/backends/gpu/ui/uiGlyphAtlas";
import {UiGpuBatches} from "../../src/backends/gpu/ui/uiGpuBatches";
import type {UiGpuTextureSource} from "../../src/backends/gpu/ui/uiGpuBatches";
import {UiGpuDrawing} from "../../src/backends/gpu/ui/uiGpuDrawing";
import {UI_GPU_INSTANCE_WORDS} from "../../src/backends/gpu/ui/uiGpuInstances";
import {FallbackAdapters, HARNESS_ORIGIN, MANIFEST_FILE, NO_TEXTURE, REPORT_PATH, RESULT_PATH_PREFIX} from "./harnessFiles";
import type {HarnessAdapter, HarnessFixture, HarnessManifest, HarnessReport} from "./harnessFiles";

const ROW_ALIGNMENT_BYTES = 256;
const UNIT_SCALE = 1;
const ATLAS_ORIGIN_PX = 0;
const FIRST_BYTE = 0;
const BLUE_BYTE = 2;
const BGRA_FORMAT: GPUTextureFormat = "bgra8unorm";
const POST = "POST";
const VALIDATION_ERRORS: GPUErrorFilter = "validation";

class UploadedAtlas implements UiGlyphAtlasUploads {
    private uploaded = false;

    public constructor(public readonly sidePx: number, private readonly texels: Uint8Array) {
    }

    public reuploadAll(): void {
        this.uploaded = false;
    }

    public takeUploads(): UiGlyphUpload[] {
        if (this.uploaded) return [];
        this.uploaded = true;
        return [{leftPx: ATLAS_ORIGIN_PX, topPx: ATLAS_ORIGIN_PX, widthPx: this.sidePx, heightPx: this.sidePx, bytes: this.texels}];
    }
}

function adapterOf(adapter: GPUAdapter): HarnessAdapter {
    const info = adapter.info;
    return {vendor: info.vendor, architecture: info.architecture, device: info.device, description: info.description, fallback: info.isFallbackAdapter};
}

function emptyOverlayOf(fixture: HarnessFixture): PixelFrame {
    const drawnTiles = new PixelDrawnTiles();
    drawnTiles.begin(fixture.widthPx, fixture.heightPx, pixelOfRgb(fixture.backgroundRgb) & PIXEL_RGB_BITS);
    const rgba = new Uint8ClampedArray(fixture.widthPx * fixture.heightPx * RGBA_BYTES_PER_PIXEL);
    return {widthPx: fixture.widthPx, heightPx: fixture.heightPx, rgba, pixelsPerScreenUnitX: UNIT_SCALE, pixelsPerScreenUnitY: UNIT_SCALE, drawnTiles};
}

function texturesOf(fixture: HarnessFixture, bytes: ArrayBuffer, firstByte: number): UiGpuTextureSource[] {
    let offset = firstByte;
    return fixture.textures.map(({sizeX, sizeY}) => {
        const rgba = new Uint8Array(bytes, offset, sizeX * sizeY * RGBA_BYTES_PER_PIXEL);
        offset += rgba.byteLength;
        return {sizeX, sizeY, rgba};
    });
}

function batchesOf(fixture: HarnessFixture, textures: readonly UiGpuTextureSource[]): UiGpuBatches {
    const batches = new UiGpuBatches();
    fixture.instanceTextures.forEach((texture, instance) => {
        if (texture !== NO_TEXTURE) batches.bind(textures[texture], instance);
    });
    return batches;
}

async function readBack(device: GPUDevice, target: GPUTexture, fixture: HarnessFixture): Promise<Uint8Array<ArrayBuffer>> {
    const rowBytes = fixture.widthPx * RGBA_BYTES_PER_PIXEL, paddedRowBytes = Math.ceil(rowBytes / ROW_ALIGNMENT_BYTES) * ROW_ALIGNMENT_BYTES;
    const buffer = device.createBuffer({size: paddedRowBytes * fixture.heightPx, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ});
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToBuffer({texture: target}, {buffer, bytesPerRow: paddedRowBytes, rowsPerImage: fixture.heightPx}, {width: fixture.widthPx, height: fixture.heightPx});
    device.queue.submit([encoder.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    const padded = new Uint8Array(buffer.getMappedRange()), rgba = new Uint8Array(rowBytes * fixture.heightPx);
    for (let row = 0; row < fixture.heightPx; row++) rgba.set(padded.subarray(row * paddedRowBytes, row * paddedRowBytes + rowBytes), row * rowBytes);
    buffer.unmap();
    buffer.destroy();
    if (target.format === BGRA_FORMAT) {
        for (let index = 0; index < rgba.length; index += RGBA_BYTES_PER_PIXEL) {
            const blue = rgba[index];
            rgba[index] = rgba[index + BLUE_BYTE];
            rgba[index + BLUE_BYTE] = blue;
        }
    }
    return rgba;
}

async function drawFixture(device: GPUDevice, format: GPUTextureFormat, fixture: HarnessFixture, bytes: ArrayBuffer): Promise<Uint8Array<ArrayBuffer>> {
    const words = new Uint32Array(bytes, FIRST_BYTE, fixture.instanceCount * UI_GPU_INSTANCE_WORDS);
    const texels = new Uint8Array(bytes, words.byteLength, fixture.atlasSidePx * fixture.atlasSidePx);
    const textures = texturesOf(fixture, bytes, words.byteLength + texels.byteLength);
    const target = device.createTexture({size: {width: fixture.widthPx, height: fixture.heightPx}, format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC});
    const frame = new GpuFrame(device, {getCurrentTexture: () => target}, {width: fixture.widthPx, height: fixture.heightPx}, format);
    const drawing = new UiGpuDrawing(device), batches = batchesOf(fixture, textures), atlas = new UploadedAtlas(fixture.atlasSidePx, texels);
    const instances = {words, count: fixture.instanceCount, capacity: fixture.instanceCount};
    frame.drawUi({encodeUi: (pass, drawnFrame) => drawing.draw(pass, drawnFrame, instances, batches, atlas, fixture.widthPx, fixture.heightPx)});
    frame.finish(emptyOverlayOf(fixture));
    const rgba = await readBack(device, target, fixture);
    drawing.dispose();
    frame.dispose();
    target.destroy();
    return rgba;
}

async function post(path: string, body: BodyInit): Promise<void> {
    await fetch(`${HARNESS_ORIGIN}/${path}`, {method: POST, body});
}

function report(sent: HarnessReport): Promise<void> {
    return post(REPORT_PATH, JSON.stringify(sent));
}

class HarnessProgress {
    public adapterOrNone: HarnessAdapter | undefined;
    public rendered = 0;
    public readonly errors: string[] = [];

    public report(): HarnessReport {
        return {...(this.adapterOrNone === undefined ? {} : {adapterOrNone: this.adapterOrNone}), rendered: this.rendered, errors: this.errors};
    }

    public failed(error: unknown): HarnessReport {
        this.errors.push(error instanceof Error ? `${error.message}\n${error.stack ?? ""}` : String(error));
        return this.report();
    }
}

async function drawFixtures(manifest: HarnessManifest, adapter: GPUAdapter, format: GPUTextureFormat, progress: HarnessProgress): Promise<HarnessReport> {
    const device = await adapter.requestDevice();
    device.addEventListener("uncapturederror", event => progress.errors.push((event as GPUUncapturedErrorEvent).error.message));
    for (const [index, fixture] of manifest.fixtures.entries()) {
        const bytes = await (await fetch(`${HARNESS_ORIGIN}/${fixture.file}`)).arrayBuffer();
        device.pushErrorScope(VALIDATION_ERRORS);
        const rgba = await drawFixture(device, format, fixture, bytes);
        const error = await device.popErrorScope();
        if (error !== null) progress.errors.push(`${fixture.name}: ${error.message}`);
        await post(RESULT_PATH_PREFIX + index, rgba);
        progress.rendered++;
    }
    device.destroy();
    return progress.report();
}

async function run(progress: HarnessProgress): Promise<HarnessReport> {
    const manifest = await (await fetch(`${HARNESS_ORIGIN}/${MANIFEST_FILE}`)).json() as HarnessManifest;
    const gpu = navigator.gpu;
    if (gpu === undefined) return {unavailableReasonOrNone: "the page has no navigator.gpu", rendered: 0, errors: []};
    const adapter = await gpu.requestAdapter({forceFallbackAdapter: manifest.fallbackAdapters === FallbackAdapters.Accepted});
    if (adapter === null) return {unavailableReasonOrNone: "navigator.gpu.requestAdapter() gave no adapter", rendered: 0, errors: []};
    const found = adapterOf(adapter);
    if (found.fallback && manifest.fallbackAdapters === FallbackAdapters.Refused) return {adapterOrNone: found, unavailableReasonOrNone: "only a fallback adapter is available", rendered: 0, errors: []};
    progress.adapterOrNone = found;
    return await drawFixtures(manifest, adapter, gpu.getPreferredCanvasFormat(), progress);
}

const progress = new HarnessProgress();
void run(progress).then(report, (error: unknown) => report(progress.failed(error)));
