import type {PointerPosition} from "../input/inputEvent";
import type {UiRect} from "../ui/node/uiRect";
import type {HostedWorldFrames} from "./hostedWorldFrames";

export interface HostedWorldViewArea {
    readonly left: number;
    readonly top: number;
    readonly visibleLeft: number;
    readonly visibleTop: number;
    readonly visibleRight: number;
    readonly visibleBottom: number;
    readonly childUnitsPerUnitX: number;
    readonly childUnitsPerUnitY: number;
}

export type LaidOutViewRect = Pick<UiRect, "x" | "y" | "width" | "height" | "clipLeft" | "clipTop" | "clipRight" | "clipBottom">;

export function hostedWorldViewArea(rect: LaidOutViewRect, uiScale: number, frames: Pick<HostedWorldFrames, "size" | "screenUnit" | "hidden">): HostedWorldViewArea | undefined {
    const screenUnit = frames.screenUnit, size = frames.size;
    if (screenUnit === undefined || frames.hidden) return undefined;
    const left = rect.x * uiScale, top = rect.y * uiScale;
    const width = rect.width * uiScale, height = rect.height * uiScale;
    return {
        left,
        top,
        visibleLeft: Math.max(left, rect.clipLeft * uiScale),
        visibleTop: Math.max(top, rect.clipTop * uiScale),
        visibleRight: Math.min(left + width, rect.clipRight * uiScale),
        visibleBottom: Math.min(top + height, rect.clipBottom * uiScale),
        childUnitsPerUnitX: size.width / screenUnit.x / width,
        childUnitsPerUnitY: size.height / screenUnit.y / height,
    };
}

export function areaContains(area: HostedWorldViewArea, {x, y}: PointerPosition): boolean {
    return x >= area.visibleLeft && x < area.visibleRight && y >= area.visibleTop && y < area.visibleBottom;
}

export function childPositionOf(area: HostedWorldViewArea, {x, y}: PointerPosition): PointerPosition {
    return {x: (x - area.left) * area.childUnitsPerUnitX, y: (y - area.top) * area.childUnitsPerUnitY};
}
