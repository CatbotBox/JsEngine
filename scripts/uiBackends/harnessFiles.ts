import type {Color} from "../../src/engine/rendering";

export const HARNESS_SCHEME = "harness";
export const HARNESS_ORIGIN = `${HARNESS_SCHEME}://bundle`;
export const HARNESS_DIRECTORY_FLAG = "--harness-dir=";
export const PAGE_FILE = "index.html";
export const PAGE_SCRIPT_FILE = "page.js";
export const MAIN_SCRIPT_FILE = "main.js";
export const MANIFEST_FILE = "fixtures.json";
export const REPORT_FILE = "report.json";
export const REPORT_PATH = "report";
export const RESULT_PATH_PREFIX = "result/";
export const NO_TEXTURE = -1;

export interface HarnessTextureSize {
    readonly sizeX: number;
    readonly sizeY: number;
}

export interface HarnessFixture {
    readonly name: string;
    readonly file: string;
    readonly widthPx: number;
    readonly heightPx: number;
    readonly backgroundRgb: Color;
    readonly instanceCount: number;
    readonly atlasSidePx: number;
    readonly textures: readonly HarnessTextureSize[];
    readonly instanceTextures: readonly number[];
}

export enum FallbackAdapters {
    Accepted = "accepted",
    Refused = "refused",
}

export interface HarnessManifest {
    readonly fixtures: readonly HarnessFixture[];
    readonly fallbackAdapters: FallbackAdapters;
}

export interface HarnessAdapter {
    readonly vendor: string;
    readonly architecture: string;
    readonly device: string;
    readonly description: string;
    readonly fallback: boolean;
}

export interface HarnessReport {
    readonly adapterOrNone?: HarnessAdapter;
    readonly unavailableReasonOrNone?: string;
    readonly rendered: number;
    readonly errors: readonly string[];
}

export function fixtureFileOf(index: number): string {
    return `fixture-${index}.bin`;
}

export function resultFileOf(index: number): string {
    return `result-${index}.rgba`;
}

export function harnessPageHtml(): string {
    return `<!doctype html><html><head><meta charset="utf-8"></head><body><script type="module" src="${PAGE_SCRIPT_FILE}"></script></body></html>`;
}
