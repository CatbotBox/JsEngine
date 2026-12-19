import {AXES, axisArrays, grownAxisArrays, remapAxisArrays} from "./flexAxis";
import type {AxisArrays} from "./flexAxis";

function differsOn(recorded: AxisArrays, current: AxisArrays, node: number): boolean {
    for (const axis of AXES) {
        if (recorded[axis][node] !== current[axis][node]) return true;
    }
    return false;
}

function copyOn(target: AxisArrays, source: AxisArrays, node: number): void {
    for (const axis of AXES) target[axis][node] = source[axis][node];
}

export class FlexIncoming {
    private _position: AxisArrays = axisArrays(0);
    private _extent: AxisArrays = axisArrays(0);
    private _clipStart: AxisArrays = axisArrays(0);
    private _clipEnd: AxisArrays = axisArrays(0);

    public allocate(capacity: number): void {
        this._position = grownAxisArrays(this._position, capacity);
        this._extent = grownAxisArrays(this._extent, capacity);
        this._clipStart = grownAxisArrays(this._clipStart, capacity);
        this._clipEnd = grownAxisArrays(this._clipEnd, capacity);
    }

    public remap(scratch: Float64Array, previousNodeOf: Int32Array, count: number): void {
        remapAxisArrays(this._position, scratch, previousNodeOf, count);
        remapAxisArrays(this._extent, scratch, previousNodeOf, count);
        remapAxisArrays(this._clipStart, scratch, previousNodeOf, count);
        remapAxisArrays(this._clipEnd, scratch, previousNodeOf, count);
    }

    public extentChanged(node: number, extent: AxisArrays): boolean {
        return differsOn(this._extent, extent, node);
    }

    public placeChanged(node: number, position: AxisArrays, clipStart: AxisArrays, clipEnd: AxisArrays): boolean {
        return differsOn(this._position, position, node) || differsOn(this._clipStart, clipStart, node) || differsOn(this._clipEnd, clipEnd, node);
    }

    public record(node: number, position: AxisArrays, extent: AxisArrays, clipStart: AxisArrays, clipEnd: AxisArrays): void {
        copyOn(this._position, position, node);
        copyOn(this._extent, extent, node);
        copyOn(this._clipStart, clipStart, node);
        copyOn(this._clipEnd, clipEnd, node);
    }

    public restoreExtent(node: number, extent: AxisArrays): void {
        copyOn(extent, this._extent, node);
    }
}
