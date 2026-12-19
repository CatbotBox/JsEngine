import {bytesOf} from "./gpuRecordedValues";
import type {GpuWriteRegion} from "./gpuWriteRegions";

export interface GpuWriteRange {
    readonly key: string;
    readonly region: GpuWriteRegion;
    readonly bytes: Uint8Array;
}

type TypedArrayView = ArrayBufferView & {readonly BYTES_PER_ELEMENT: number};
type Coordinates = readonly [number, number, number];

const BYTE_ELEMENT = 1;
const NO_OFFSET = 0;
const ORIGIN = 0;
const SINGLE_TEXEL = 1;
const FIRST_MIP_LEVEL = 0;
const ALL_ASPECTS: GPUTextureAspect = "all";
const LAST_LAYER_OFFSET = 1;
const FLAT_START = 0;
const FLAT_END = 1;

function elementBytesOf(data: GPUAllowSharedBufferSource): number {
    if (!ArrayBuffer.isView(data) || data instanceof DataView) return BYTE_ELEMENT;
    return (data as TypedArrayView).BYTES_PER_ELEMENT;
}

function wholeBytesOf(data: GPUAllowSharedBufferSource): Uint8Array {
    return ArrayBuffer.isView(data) ? bytesOf(data) : new Uint8Array(data);
}

function clampedBytes(whole: Uint8Array, start: number, length: number): Uint8Array {
    const begin = Math.min(start, whole.byteLength);
    return whole.subarray(begin, Math.min(begin + Math.max(NO_OFFSET, length), whole.byteLength));
}

function isIterable(value: object): value is Iterable<number> {
    return typeof (value as Partial<Iterable<number>>)[Symbol.iterator] === "function";
}

function originOf(originOrNone: GPUOrigin3D | undefined): Coordinates {
    if (originOrNone === undefined) return [ORIGIN, ORIGIN, ORIGIN];
    if (isIterable(originOrNone)) {
        const [x = ORIGIN, y = ORIGIN, z = ORIGIN] = originOrNone;
        return [x, y, z];
    }
    return [originOrNone.x ?? ORIGIN, originOrNone.y ?? ORIGIN, originOrNone.z ?? ORIGIN];
}

function extentOf(size: GPUExtent3DStrict): Coordinates {
    if (isIterable(size)) {
        const [width = SINGLE_TEXEL, height = SINGLE_TEXEL, depth = SINGLE_TEXEL] = size;
        return [width, height, depth];
    }
    return [size.width, size.height ?? SINGLE_TEXEL, size.depthOrArrayLayers ?? SINGLE_TEXEL];
}

export function bufferWriteRange(id: number, bufferOffset: number, data: GPUAllowSharedBufferSource, dataOffsetOrNone: number | undefined, sizeOrNone: number | undefined): GpuWriteRange {
    const whole = wholeBytesOf(data), elementBytes = elementBytesOf(data);
    const start = (dataOffsetOrNone ?? NO_OFFSET) * elementBytes;
    const bytes = clampedBytes(whole, start, sizeOrNone === undefined ? whole.byteLength - start : sizeOrNone * elementBytes);
    const resource = `buffer ${id}`;
    const end = bufferOffset + bytes.byteLength;
    return {key: `${resource} ${bufferOffset} ${bytes.byteLength}`, region: {resource, aspect: ALL_ASPECTS, box: [bufferOffset, end, FLAT_START, FLAT_END, FLAT_START, FLAT_END]}, bytes};
}

export function textureWriteRange(id: number, destination: GPUTexelCopyTextureInfo, data: GPUAllowSharedBufferSource, layout: GPUTexelCopyBufferLayout, size: GPUExtent3DStrict): GpuWriteRange {
    const [x, y, z] = originOf(destination.origin);
    const [width, height, depth] = extentOf(size);
    const whole = wholeBytesOf(data), start = layout.offset ?? NO_OFFSET;
    const rowsPerImage = layout.rowsPerImage ?? height;
    const length = layout.bytesPerRow === undefined ? whole.byteLength - start : layout.bytesPerRow * (rowsPerImage * (depth - LAST_LAYER_OFFSET) + height);
    const resource = `texture ${id} ${destination.mipLevel ?? FIRST_MIP_LEVEL}`, aspect = destination.aspect ?? ALL_ASPECTS;
    const key = `${resource} ${x},${y},${z} ${width},${height},${depth} ${aspect} ${layout.bytesPerRow} ${layout.rowsPerImage}`;
    return {key, region: {resource, aspect, box: [x, x + width, y, y + height, z, z + depth]}, bytes: clampedBytes(whole, start, length)};
}
