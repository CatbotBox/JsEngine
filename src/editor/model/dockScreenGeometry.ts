import type {DockSize} from "../../engine/ui/dock/dockGeometry";
import type {DockBounds} from "../../engine/ui/dock/dockLayout";
import {HALF} from "../../engine/math/units";

export interface DockPoint {
    readonly x: number;
    readonly y: number;
}

export interface DockWindowMetrics {
    readonly screenX: number;
    readonly screenY: number;
    readonly outerWidth: number;
    readonly outerHeight: number;
    readonly innerWidth: number;
    readonly innerHeight: number;
}

export interface DockPointerSample {
    readonly screenX: number;
    readonly screenY: number;
    readonly clientX: number;
    readonly clientY: number;
}

export interface DockChrome {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
}

export interface DockScreenWindow {
    readonly id: string;
    readonly rect: DockBounds;
}

export const SPLITTER_THICKNESS_PX = 5;
export const ROOT_EDGE_BAND_PX = 16;
export const MIN_FLOATING_WIDTH_PX = 240;
export const MIN_FLOATING_HEIGHT_PX = 160;

const CHROME_TOLERANCE_PX = 2;

export function estimatedChrome(metrics: DockWindowMetrics, scale: number): DockChrome {
    const width = Math.max(0, metrics.outerWidth - metrics.innerWidth * scale);
    const height = Math.max(0, metrics.outerHeight - metrics.innerHeight * scale);
    const left = width * HALF;
    return {left, top: Math.max(0, height - left), width, height};
}

export function measuredChrome(metrics: DockWindowMetrics, sample: DockPointerSample, scale: number): DockChrome {
    const estimated = estimatedChrome(metrics, scale);
    const left = sample.screenX - sample.clientX * scale - metrics.screenX;
    const top = sample.screenY - sample.clientY * scale - metrics.screenY;
    const plausible = left >= -CHROME_TOLERANCE_PX && left <= estimated.width + CHROME_TOLERANCE_PX && top >= -CHROME_TOLERANCE_PX && top <= estimated.height + CHROME_TOLERANCE_PX;
    return plausible ? {left, top, width: estimated.width, height: estimated.height} : estimated;
}

export function contentOrigin(metrics: DockWindowMetrics, chrome: DockChrome): DockPoint {
    return {x: metrics.screenX + chrome.left, y: metrics.screenY + chrome.top};
}

export function clientPointAt(screen: DockPoint, origin: DockPoint, scale: number): DockPoint {
    return {x: (screen.x - origin.x) / scale, y: (screen.y - origin.y) / scale};
}

export function screenPointAt(client: DockPoint, origin: DockPoint, scale: number): DockPoint {
    return {x: origin.x + client.x * scale, y: origin.y + client.y * scale};
}

export function outerRectOf(metrics: DockWindowMetrics): DockBounds {
    return {x: metrics.screenX, y: metrics.screenY, width: metrics.outerWidth, height: metrics.outerHeight};
}

export function windowAtScreenPoint(point: DockPoint, windows: readonly DockScreenWindow[]): string | undefined {
    return windows.find(window => point.x >= window.rect.x && point.x < window.rect.x + window.rect.width && point.y >= window.rect.y && point.y < window.rect.y + window.rect.height)?.id;
}

export function floatingWindowBounds(contentTopLeft: DockPoint, content: DockSize, scale: number, chrome: DockChrome): DockBounds {
    return {
        x: Math.round(contentTopLeft.x - chrome.left),
        y: Math.round(contentTopLeft.y - chrome.top),
        width: Math.round(Math.max(MIN_FLOATING_WIDTH_PX, content.width) * scale + chrome.width),
        height: Math.round(Math.max(MIN_FLOATING_HEIGHT_PX, content.height) * scale + chrome.height),
    };
}
