import {PIXEL_SCALE_LIMITS} from "../../engine/rendering/pixelScale";
import {isRenderBackendKind} from "../../engine/rendering/renderBackend";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";

export const DEFAULT_RENDER_BACKEND: RenderBackendKind = "cells";

export function requestedRasterWorkersFromQuery(search: string): number | undefined {
    return wholeNumberFromQuery(search, "threads", 0, Number.POSITIVE_INFINITY);
}

export const BACKEND_QUERY_PARAMETER = "backend";
export const PIXEL_SCALE_QUERY_PARAMETER = "scale";
export const AUTOSTART_QUERY_PARAMETER = "autostart";

const AUTOSTART_REQUESTED = "1";

export function autostartFromQuery(search: string): boolean {
    return new URLSearchParams(search).get(AUTOSTART_QUERY_PARAMETER) === AUTOSTART_REQUESTED;
}

export function renderBackendFromQuery(search: string, defaultBackend: RenderBackendKind = DEFAULT_RENDER_BACKEND): RenderBackendKind {
    const value = new URLSearchParams(search).get(BACKEND_QUERY_PARAMETER)?.trim();
    return isRenderBackendKind(value) ? value : defaultBackend;
}

export interface FixedTerminalSize {
    readonly columns?: number;
    readonly rows?: number;
}

export const FIXED_TERMINAL_LIMITS = {minColumns: 10, minRows: 5, max: 1000} as const;

export function fixedTerminalSizeFromQuery(search: string): FixedTerminalSize {
    const columns = wholeNumberFromQuery(search, "cols", FIXED_TERMINAL_LIMITS.minColumns, FIXED_TERMINAL_LIMITS.max);
    const rows = wholeNumberFromQuery(search, "rows", FIXED_TERMINAL_LIMITS.minRows, FIXED_TERMINAL_LIMITS.max);
    return {
        ...(columns === undefined ? {} : {columns}),
        ...(rows === undefined ? {} : {rows}),
    };
}

export {PIXEL_SCALE_LIMITS};

export function pixelScaleFromQuery(search: string): number | undefined {
    return wholeNumberFromQuery(search, PIXEL_SCALE_QUERY_PARAMETER, PIXEL_SCALE_LIMITS.min, PIXEL_SCALE_LIMITS.max);
}

export interface FixedFramebufferSize {
    readonly widthPx?: number;
    readonly heightPx?: number;
}

export const FIXED_FRAMEBUFFER_LIMITS = {minPx: 64, maxPx: 4096} as const;

export function fixedFramebufferSizeFromQuery(search: string): FixedFramebufferSize {
    const widthPx = wholeNumberFromQuery(search, "width", FIXED_FRAMEBUFFER_LIMITS.minPx, FIXED_FRAMEBUFFER_LIMITS.maxPx);
    const heightPx = wholeNumberFromQuery(search, "height", FIXED_FRAMEBUFFER_LIMITS.minPx, FIXED_FRAMEBUFFER_LIMITS.maxPx);
    return {
        ...(widthPx === undefined ? {} : {widthPx}),
        ...(heightPx === undefined ? {} : {heightPx}),
    };
}

function wholeNumberFromQuery(search: string, name: string, min: number, max: number): number | undefined {
    const value = new URLSearchParams(search).get(name);
    if (value === null || !/^\d+$/.test(value.trim())) return undefined;
    const number = Number.parseInt(value, 10);
    return number >= min && number <= max ? number : undefined;
}
