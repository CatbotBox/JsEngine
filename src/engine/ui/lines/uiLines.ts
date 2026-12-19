import type {TextColor} from "../../rendering/textColor";
import {UiNodeComponent} from "../node/uiNodeComponent";

export const UI_LINE_X0 = 0;
export const UI_LINE_Y0 = 1;
export const UI_LINE_X1 = 2;
export const UI_LINE_Y1 = 3;
export const UI_LINE_FLOATS = 4;
export const DEFAULT_LINE_THICKNESS = 1;

const INITIAL_CAPACITY_LINES = 16;
const CAPACITY_GROWTH_FACTOR = 2;
const MAX_THICKNESS = 255;

function thicknessOf(thickness: number): number {
    return Number.isFinite(thickness) ? Math.min(MAX_THICKNESS, Math.max(DEFAULT_LINE_THICKNESS, Math.round(thickness))) : DEFAULT_LINE_THICKNESS;
}

export class UiLines extends UiNodeComponent {
    private _count = 0;
    private _points = new Float64Array(INITIAL_CAPACITY_LINES * UI_LINE_FLOATS);
    private _colors = new Int32Array(INITIAL_CAPACITY_LINES);
    private _thicknesses = new Uint8Array(INITIAL_CAPACITY_LINES);
    private _version = 0;

    public get count(): number {
        return this._count;
    }

    public get points(): Float64Array {
        return this._points;
    }

    public get colors(): Int32Array {
        return this._colors;
    }

    public get thicknesses(): Uint8Array {
        return this._thicknesses;
    }

    public get version(): number {
        return this._version;
    }

    public clear(): void {
        this._count = 0;
        this._version++;
    }

    public line(x0: number, y0: number, x1: number, y1: number, color: TextColor, thickness: number = DEFAULT_LINE_THICKNESS): void {
        const line = this._count;
        this.ensureCapacity(line + 1);
        const base = line * UI_LINE_FLOATS, points = this._points;
        points[base + UI_LINE_X0] = x0;
        points[base + UI_LINE_Y0] = y0;
        points[base + UI_LINE_X1] = x1;
        points[base + UI_LINE_Y1] = y1;
        this._colors[line] = color as number;
        this._thicknesses[line] = thicknessOf(thickness);
        this._count = line + 1;
        this._version++;
    }

    public polyline(xs: readonly number[], ys: readonly number[], color: TextColor, thickness: number = DEFAULT_LINE_THICKNESS): void {
        const corners = Math.min(xs.length, ys.length);
        for (let corner = 1; corner < corners; corner++) this.line(xs[corner - 1], ys[corner - 1], xs[corner], ys[corner], color, thickness);
    }

    private ensureCapacity(count: number): void {
        if (count <= this._colors.length) return;
        let capacity = this._colors.length;
        while (capacity < count) capacity *= CAPACITY_GROWTH_FACTOR;
        const points = new Float64Array(capacity * UI_LINE_FLOATS);
        points.set(this._points);
        const colors = new Int32Array(capacity);
        colors.set(this._colors);
        const thicknesses = new Uint8Array(capacity);
        thicknesses.set(this._thicknesses);
        this._points = points;
        this._colors = colors;
        this._thicknesses = thicknesses;
    }
}

export type ReadonlyUiLines = Pick<UiLines, "count" | "points" | "colors" | "thicknesses" | "version">;
