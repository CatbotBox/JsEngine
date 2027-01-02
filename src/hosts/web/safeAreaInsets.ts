import {NO_COVERED_SCREEN_EDGES} from "../../engine/rendering/coveredScreenEdges";
import type {CoveredScreenEdges} from "../../engine/rendering/coveredScreenEdges";
import type {TouchOverlayRect, TouchOverlaySize} from "./touchControlsDom";

const NOTHING_PX = 0;
const WHOLE_LENGTH = 1;
const PROBE_ELEMENT = "div";
const PROBE_STYLE = [
    "position: fixed",
    "left: 0",
    "top: 0",
    "width: 0",
    "height: 0",
    "visibility: hidden",
    "pointer-events: none",
    "padding-left: env(safe-area-inset-left, 0px)",
    "padding-top: env(safe-area-inset-top, 0px)",
    "padding-right: env(safe-area-inset-right, 0px)",
    "padding-bottom: env(safe-area-inset-bottom, 0px)",
].join("; ");

export interface SafeAreaInsets {
    readonly leftPx: number;
    readonly topPx: number;
    readonly rightPx: number;
    readonly bottomPx: number;
}

export const NO_SAFE_AREA_INSETS: SafeAreaInsets = {leftPx: NOTHING_PX, topPx: NOTHING_PX, rightPx: NOTHING_PX, bottomPx: NOTHING_PX};

interface SafeAreaProbeStyle {
    readonly paddingLeft: string;
    readonly paddingTop: string;
    readonly paddingRight: string;
    readonly paddingBottom: string;
}

export interface SafeAreaProbeElement {
    readonly style: {cssText: string};
    remove(): void;
}

interface SafeAreaProbePage<E extends SafeAreaProbeElement> {
    readonly body: {append(probe: E): void};
    createElement(tagName: typeof PROBE_ELEMENT): E;
}

export interface SafeAreaProbe<E extends SafeAreaProbeElement = SafeAreaProbeElement> {
    readonly element: E;
    insets(): SafeAreaInsets;
    remove(): void;
}

function pixelsOf(cssLength: string): number {
    const px = Number.parseFloat(cssLength);
    return Number.isFinite(px) ? px : NOTHING_PX;
}

export function mountSafeAreaProbe<E extends SafeAreaProbeElement>(page: SafeAreaProbePage<E>, computedStyleOf: (probe: E) => SafeAreaProbeStyle): SafeAreaProbe<E> {
    const probe = page.createElement(PROBE_ELEMENT);
    probe.style.cssText = PROBE_STYLE;
    page.body.append(probe);
    return {
        element: probe,
        insets: () => {
            const style = computedStyleOf(probe);
            return {
                leftPx: pixelsOf(style.paddingLeft),
                topPx: pixelsOf(style.paddingTop),
                rightPx: pixelsOf(style.paddingRight),
                bottomPx: pixelsOf(style.paddingBottom),
            };
        },
        remove: () => probe.remove(),
    };
}

function coveredEdgePx(insetPx: number, distanceToViewportEdgePx: number, containerLengthPx: number): number {
    const overlapPx = insetPx - Math.max(NOTHING_PX, distanceToViewportEdgePx);
    return Math.min(containerLengthPx, Math.max(NOTHING_PX, overlapPx));
}

export function coveredContainerEdges(container: TouchOverlayRect, viewport: TouchOverlaySize, insets: SafeAreaInsets): SafeAreaInsets {
    return {
        leftPx: coveredEdgePx(insets.leftPx, container.left, container.width),
        topPx: coveredEdgePx(insets.topPx, container.top, container.height),
        rightPx: coveredEdgePx(insets.rightPx, viewport.widthPx - container.left - container.width, container.width),
        bottomPx: coveredEdgePx(insets.bottomPx, viewport.heightPx - container.top - container.height, container.height),
    };
}

function leavesUncoveredPart(startFraction: number, endFraction: number): boolean {
    return startFraction + endFraction < WHOLE_LENGTH;
}

export function coveredContainerFractions(container: TouchOverlayRect, viewport: TouchOverlaySize, insets: SafeAreaInsets): CoveredScreenEdges {
    const covered = coveredContainerEdges(container, viewport, insets);
    const left = covered.leftPx / container.width, right = covered.rightPx / container.width;
    const top = covered.topPx / container.height, bottom = covered.bottomPx / container.height;
    return {
        ...NO_COVERED_SCREEN_EDGES,
        ...(leavesUncoveredPart(left, right) ? {left, right} : {}),
        ...(leavesUncoveredPart(top, bottom) ? {top, bottom} : {}),
    };
}
