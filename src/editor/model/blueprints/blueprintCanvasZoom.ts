import {boundsOf} from "./blueprintGeometry";
import type {BlueprintCanvasScale, BlueprintPoint, BlueprintRect, BlueprintSize} from "./blueprintGeometry";
import {middleOf} from "./blueprintView";
import type {BlueprintView} from "./blueprintView";
import {nearestZoomStep, smallestZoomStep, UNZOOMED, zoomStepAfter} from "./blueprintZoom";

export interface BlueprintZoomHost {
    readonly zoomSteps: readonly number[];

    shownZoom(level: number): BlueprintCanvasScale;

    viewSize(): BlueprintSize;
}

const NO_NOTCHES = 0;
const LAST = -1;

export class BlueprintCanvasZoom {
    private wheelNotches = NO_NOTCHES;

    public constructor(private readonly view: BlueprintView, private readonly host: BlueprintZoomHost) {
    }

    public get level(): number {
        return this.view.zoom;
    }

    public canStep(stepCount: number): boolean {
        return zoomStepAfter(this.host.zoomSteps, this.view.zoom, stepCount) !== this.view.zoom;
    }

    public step(stepCount: number): void {
        this.zoomTo(zoomStepAfter(this.host.zoomSteps, this.view.zoom, stepCount), this.middle());
    }

    public reset(): void {
        this.zoomTo(UNZOOMED, this.middle());
    }

    public restore(level: number): void {
        this.view.setZoom(level, this.host.shownZoom(level));
    }

    public refresh(): void {
        this.zoomTo(nearestZoomStep(this.host.zoomSteps, this.view.zoom), this.middle());
    }

    public wheel(notches: number, point: BlueprintPoint): void {
        const pending = this.wheelNotches + notches, stepCount = Math.trunc(pending);
        this.wheelNotches = pending - stepCount;
        if (stepCount !== NO_NOTCHES) this.zoomTo(zoomStepAfter(this.host.zoomSteps, this.view.zoom, stepCount), point);
    }

    public fit(rects: readonly BlueprintRect[]): void {
        const bounds = boundsOf(rects);
        if (bounds === undefined) return;
        const steps = this.host.zoomSteps, size = this.host.viewSize();
        const fitting = steps.filter(level => level <= UNZOOMED && this.view.fits(bounds, size, this.host.shownZoom(level)));
        this.zoomTo(fitting.at(LAST) ?? smallestZoomStep(steps), middleOf(size));
        this.view.frame([bounds], size);
    }

    private middle(): BlueprintPoint {
        return middleOf(this.host.viewSize());
    }

    private zoomTo(level: number, point: BlueprintPoint): void {
        const shown = this.host.shownZoom(level), current = this.view.shownZoom;
        if (level !== this.view.zoom || shown.x !== current.x || shown.y !== current.y) this.view.zoomAbout(level, shown, point);
    }
}
