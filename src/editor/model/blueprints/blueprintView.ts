import {boundsOf} from "./blueprintGeometry";
import type {BlueprintCanvasScale, BlueprintPoint, BlueprintRect, BlueprintSize} from "./blueprintGeometry";

const HALF = 0.5;
const GRAPH_ORIGIN: BlueprintPoint = {x: 0, y: 0};

export class BlueprintView {
    private shownOrigin: BlueprintPoint = GRAPH_ORIGIN;

    public constructor(private shownScale: BlueprintCanvasScale) {
    }

    public get origin(): BlueprintPoint {
        return this.shownOrigin;
    }

    public get scale(): BlueprintCanvasScale {
        return this.shownScale;
    }

    public setScale(scale: BlueprintCanvasScale): void {
        this.shownScale = scale;
    }

    public setOrigin(origin: BlueprintPoint): void {
        this.shownOrigin = origin;
    }

    public toGraph(point: BlueprintPoint): BlueprintPoint {
        return {x: this.shownOrigin.x + point.x / this.shownScale.x, y: this.shownOrigin.y + point.y / this.shownScale.y};
    }

    public toUi(point: BlueprintPoint): BlueprintPoint {
        return {x: (point.x - this.shownOrigin.x) * this.shownScale.x, y: (point.y - this.shownOrigin.y) * this.shownScale.y};
    }

    public panBy(dx: number, dy: number): void {
        this.shownOrigin = {x: this.shownOrigin.x - dx / this.shownScale.x, y: this.shownOrigin.y - dy / this.shownScale.y};
    }

    public centreOf(viewSize: BlueprintSize): BlueprintPoint {
        return this.toGraph({x: viewSize.width * HALF, y: viewSize.height * HALF});
    }

    public frame(rects: readonly BlueprintRect[], viewSize: BlueprintSize): void {
        const bounds = boundsOf(rects);
        if (bounds === undefined) return;
        const centre = {x: bounds.x + bounds.width * HALF, y: bounds.y + bounds.height * HALF};
        this.shownOrigin = {x: centre.x - viewSize.width * HALF / this.shownScale.x, y: centre.y - viewSize.height * HALF / this.shownScale.y};
    }
}
