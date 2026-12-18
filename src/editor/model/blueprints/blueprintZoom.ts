import type {BlueprintCanvasScale} from "./blueprintGeometry";

export const UNZOOMED = 1;
export const UNZOOMED_SCALE: BlueprintCanvasScale = {x: UNZOOMED, y: UNZOOMED};

const FIRST_STEP = 0;
const LAST_STEP_OFFSET = 1;

export function nearestZoomStep(steps: readonly number[], level: number): number {
    if (steps.length === 0) return UNZOOMED;
    let nearest = steps[FIRST_STEP];
    for (const step of steps) if (Math.abs(step - level) < Math.abs(nearest - level)) nearest = step;
    return nearest;
}

export function smallestZoomStep(steps: readonly number[]): number {
    return steps.length === 0 ? UNZOOMED : steps[FIRST_STEP];
}

export function zoomStepAfter(steps: readonly number[], level: number, stepCount: number): number {
    if (steps.length === 0) return UNZOOMED;
    const index = steps.indexOf(nearestZoomStep(steps, level)) + stepCount;
    return steps[Math.min(steps.length - LAST_STEP_OFFSET, Math.max(FIRST_STEP, index))];
}

export function evenZoom(level: number): BlueprintCanvasScale {
    return {x: level, y: level};
}
