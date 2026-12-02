import {FIXED_FRAMEBUFFER_LIMITS, fixedFramebufferSizeFromQuery, PIXEL_SCALE_LIMITS, pixelScaleFromQuery} from "./pageQueryParameters";
import type {FixedFramebufferSize} from "./pageQueryParameters";

export const PIXELATED_IMAGE_RENDERING = "pixelated";
export const NO_SCREEN_UNITS = 0;

export interface PixelCanvasDisplayOptions {
    readonly fixed?: FixedFramebufferSize;
    readonly devicePixelsPerFramebufferPixel?: number;
}

export interface ScreenUnitPx {
    readonly x: number;
    readonly y: number;
}

export interface FramebufferFit {
    readonly widthPx: number;
    readonly heightPx: number;
    readonly cssWidthPx: number;
    readonly cssHeightPx: number;
}

export interface ContainerSize {
    readonly width: number;
    readonly height: number;
}

function fittedPixels(availableDevicePx: number, devicePixelsPerFramebufferPixel: number): number {
    return Math.min(FIXED_FRAMEBUFFER_LIMITS.maxPx, Math.max(FIXED_FRAMEBUFFER_LIMITS.minPx, Math.floor(availableDevicePx / devicePixelsPerFramebufferPixel)));
}

function defaultDevicePixelsPerFramebufferPixel(devicePixelRatio: number): number {
    return Math.min(PIXEL_SCALE_LIMITS.max, Math.max(PIXEL_SCALE_LIMITS.min, Math.round(devicePixelRatio)));
}

export function fitFramebuffer(container: ContainerSize, devicePixelRatio: number, options: PixelCanvasDisplayOptions): FramebufferFit {
    const scale = options.devicePixelsPerFramebufferPixel ?? defaultDevicePixelsPerFramebufferPixel(devicePixelRatio);
    const widthPx = options.fixed?.widthPx ?? fittedPixels(container.width * devicePixelRatio, scale);
    const heightPx = options.fixed?.heightPx ?? fittedPixels(container.height * devicePixelRatio, scale);
    return {widthPx, heightPx, cssWidthPx: widthPx * scale / devicePixelRatio, cssHeightPx: heightPx * scale / devicePixelRatio};
}

export function pixelCanvasDisplayOptionsFromQuery(search: string, defaultPixelScale?: number): PixelCanvasDisplayOptions {
    return {
        fixed: fixedFramebufferSizeFromQuery(search),
        devicePixelsPerFramebufferPixel: pixelScaleFromQuery(search) ?? defaultPixelScale,
    };
}
