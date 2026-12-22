import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import {BACKEND_QUERY_PARAMETER, renderBackendFromQuery} from "./pageQueryParameters";

export const GPU_DEVICE_LOST_NOTICE_KEY = "jsengine.gpuDeviceLostNotice";

const RELOADED_BACKEND: RenderBackendKind = "pixels";
const QUERY_START = "?";
const NOTICE_TAG = "p";
const START_SELECTOR = ".start";

export interface NoticeStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

export interface ReloadablePageLocation {
    readonly pathname: string;
    readonly search: string;
    readonly hash: string;
    replace(url: string): void;
}

export interface NoticeParagraph {
    textContent: string | null;
}

export interface NoticeHost {
    readonly ownerDocument: {createElement(tagName: "p"): NoticeParagraph};
    querySelector(selector: string): unknown;
    insertBefore(node: NoticeParagraph, child: unknown): unknown;
}

export type NoticeWarning = (notice: string) => void;

export function gpuDeviceLostNotice(message: string): string {
    return `Reloaded with ?${BACKEND_QUERY_PARAMETER}=${RELOADED_BACKEND} because ${message}`;
}

export function gpuStartupFallbackNotice(message: string): string {
    return `Started with ?${BACKEND_QUERY_PARAMETER}=${RELOADED_BACKEND} because ${message}`;
}

export function searchWithPixelsBackend(search: string): string {
    const parameters = new URLSearchParams(search);
    parameters.set(BACKEND_QUERY_PARAMETER, RELOADED_BACKEND);
    return QUERY_START + parameters.toString();
}

export function asksForPixelsBackend(search: string): boolean {
    return renderBackendFromQuery(search) === RELOADED_BACKEND;
}

function keepNotice(storageOrNone: NoticeStorage | undefined, notice: string): void {
    try {
        storageOrNone?.setItem(GPU_DEVICE_LOST_NOTICE_KEY, notice);
    } catch {
        return;
    }
}

export function reloadWithPixelsBackend(message: string, location: ReloadablePageLocation, storageOrNone: NoticeStorage | undefined, warn: NoticeWarning): void {
    const notice = gpuDeviceLostNotice(message);
    warn(notice);
    keepNotice(storageOrNone, notice);
    location.replace(location.pathname + searchWithPixelsBackend(location.search) + location.hash);
}

export function takeGpuDeviceLostNotice(storageOrNone: NoticeStorage | undefined): string | undefined {
    try {
        const notice = storageOrNone?.getItem(GPU_DEVICE_LOST_NOTICE_KEY) ?? null;
        if (notice === null) return undefined;
        storageOrNone!.removeItem(GPU_DEVICE_LOST_NOTICE_KEY);
        return notice;
    } catch {
        return undefined;
    }
}

export function pageSessionStorage(): NoticeStorage | undefined {
    try {
        return typeof sessionStorage === "undefined" ? undefined : sessionStorage;
    } catch {
        return undefined;
    }
}

export function showGpuDeviceLostNotice(host: NoticeHost, noticeOrNone: string | undefined, warn: NoticeWarning): void {
    if (noticeOrNone === undefined) return;
    warn(noticeOrNone);
    const paragraph = host.ownerDocument.createElement(NOTICE_TAG);
    paragraph.textContent = noticeOrNone;
    host.insertBefore(paragraph, host.querySelector(START_SELECTOR));
}
