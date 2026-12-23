import type {DockSize} from "../../engine/ui/dock/dockGeometry";
import type {DockBounds} from "../../engine/ui/dock/dockLayout";
import {HALF} from "../../engine/math/units";

interface DockPoint {
    readonly x: number;
    readonly y: number;
}

export interface FloatingPanelPlacement {
    readonly surface: DockSize;
    readonly minimum: DockSize;
    readonly step: number;
}

export const DEFAULT_FLOATING_PANEL_SIZE: DockSize = {width: 48, height: 16};
export const FLOATED_TAB_OFFSET: DockPoint = {x: 2, y: 1};

const SURFACE_START = 0;

function snapped(length: number, step: number): number {
    return Math.round(length / step) * step;
}

function within(value: number, lowest: number, highest: number): number {
    return Math.max(lowest, Math.min(highest, value));
}

function lengthOnSurface(length: number, minimum: number, surface: number, step: number): number {
    return Math.min(surface, Math.max(minimum, snapped(length, step)));
}

export function keptOnSurface(bounds: DockBounds, placement: FloatingPanelPlacement): DockBounds {
    const {surface, minimum, step} = placement;
    const width = lengthOnSurface(bounds.width, minimum.width, surface.width, step);
    const height = lengthOnSurface(bounds.height, minimum.height, surface.height, step);
    return {
        x: within(snapped(bounds.x, step), SURFACE_START, surface.width - width),
        y: within(snapped(bounds.y, step), SURFACE_START, surface.height - height),
        width,
        height,
    };
}

export function movedBounds(start: DockBounds, dx: number, dy: number, placement: FloatingPanelPlacement): DockBounds {
    return keptOnSurface({...start, x: start.x + dx, y: start.y + dy}, placement);
}

export function resizedBounds(start: DockBounds, dWidth: number, dHeight: number, placement: FloatingPanelPlacement): DockBounds {
    const {surface, minimum} = placement;
    const width = within(start.width + dWidth, minimum.width, surface.width - start.x);
    const height = within(start.height + dHeight, minimum.height, surface.height - start.y);
    return keptOnSurface({...start, width, height}, placement);
}

export function floatedPanelBounds(shownStackOrNone: DockBounds | undefined, placement: FloatingPanelPlacement): DockBounds {
    if (shownStackOrNone === undefined) {
        const {surface} = placement, size = DEFAULT_FLOATING_PANEL_SIZE;
        return keptOnSurface({x: (surface.width - size.width) * HALF, y: (surface.height - size.height) * HALF, ...size}, placement);
    }
    const stack = shownStackOrNone;
    return keptOnSurface({x: stack.x + FLOATED_TAB_OFFSET.x, y: stack.y + FLOATED_TAB_OFFSET.y, width: stack.width, height: stack.height}, placement);
}
