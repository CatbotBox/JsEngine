import {boundsOf} from "./blueprintGeometry";
import type {BlueprintCanvasScale, BlueprintPoint, BlueprintRect, BlueprintSize} from "./blueprintGeometry";
import {UNZOOMED, UNZOOMED_SCALE} from "./blueprintZoom";

const HALF = 0.5;
const GRAPH_ORIGIN: BlueprintPoint = {x: 0, y: 0};

export class BlueprintView {
    private shownOrigin: BlueprintPoint = GRAPH_ORIGIN;
    private zoomLevel = UNZOOMED;
    private zoomShown: BlueprintCanvasScale = UNZOOMED_SCALE;
    private zoomedScale: BlueprintCanvasScale;

    public constructor(private baseScale: BlueprintCanvasScale) {
        this.zoomedScale = baseScale;
    }

    public get origin(): BlueprintPoint {
        return this.shownOrigin;
    }

    public get scale(): BlueprintCanvasScale {
        return this.zoomedScale;
    }

    public get zoom(): number {
        return this.zoomLevel;
    }

    public get shownZoom(): BlueprintCanvasScale {
        return this.zoomShown;
    }

    public setScale(scale: BlueprintCanvasScale): void {
        this.baseScale = scale;
        this.rescale();
    }

    public setOrigin(origin: BlueprintPoint): void {
        this.shownOrigin = origin;
    }

    public setZoom(level: number, shown: BlueprintCanvasScale): void {
        this.zoomLevel = level;
        this.zoomShown = shown;
        this.rescale();
    }

    public zoomAbout(level: number, shown: BlueprintCanvasScale, point: BlueprintPoint): void {
        const held = this.toGraph(point);
        this.setZoom(level, shown);
        this.shownOrigin = {x: held.x - point.x / this.zoomedScale.x, y: held.y - point.y / this.zoomedScale.y};
    }

    public within(contentZoom: number): BlueprintView {
        const view = new BlueprintView(this.baseScale);
        view.shownOrigin = this.shownOrigin;
        view.setZoom(this.zoomLevel, {x: this.zoomShown.x / contentZoom, y: this.zoomShown.y / contentZoom});
        return view;
    }

    public fits(rect: BlueprintRect, viewSize: BlueprintSize, shown: BlueprintCanvasScale): boolean {
        return rect.width * this.baseScale.x * shown.x <= viewSize.width && rect.height * this.baseScale.y * shown.y <= viewSize.height;
    }

    public toGraph(point: BlueprintPoint): BlueprintPoint {
        return {x: this.shownOrigin.x + point.x / this.zoomedScale.x, y: this.shownOrigin.y + point.y / this.zoomedScale.y};
    }

    public toUi(point: BlueprintPoint): BlueprintPoint {
        return {x: (point.x - this.shownOrigin.x) * this.zoomedScale.x, y: (point.y - this.shownOrigin.y) * this.zoomedScale.y};
    }

    public panBy(dx: number, dy: number): void {
        this.shownOrigin = {x: this.shownOrigin.x - dx / this.zoomedScale.x, y: this.shownOrigin.y - dy / this.zoomedScale.y};
    }

    public centreOf(viewSize: BlueprintSize): BlueprintPoint {
        return this.toGraph(middleOf(viewSize));
    }

    public frame(rects: readonly BlueprintRect[], viewSize: BlueprintSize): void {
        const bounds = boundsOf(rects);
        if (bounds === undefined) return;
        const centre = {x: bounds.x + bounds.width * HALF, y: bounds.y + bounds.height * HALF};
        this.shownOrigin = {x: centre.x - viewSize.width * HALF / this.zoomedScale.x, y: centre.y - viewSize.height * HALF / this.zoomedScale.y};
    }

    private rescale(): void {
        const base = this.baseScale, shown = this.zoomShown;
        this.zoomedScale = shown.x === UNZOOMED && shown.y === UNZOOMED ? base : {x: base.x * shown.x, y: base.y * shown.y};
    }
}

export function middleOf(viewSize: BlueprintSize): BlueprintPoint {
    return {x: viewSize.width * HALF, y: viewSize.height * HALF};
}
