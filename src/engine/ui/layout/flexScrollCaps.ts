import {AXES, AXIS_X, AXIS_Y, axisArrays, crossOf, grownAxisArrays, grownColumn, remapAxisArrays, remapColumn} from "./flexAxis";
import type {Axis, AxisArrays} from "./flexAxis";
import {alwaysReservedOn, clampOn, DEFAULT_FLEX_CONTAINER, DEFAULT_FLEX_SIZE, fitSizeOn, mainAxisOf, minOn, modeOn, paddingOn, scrollsOn} from "./flexLayout";
import type {FlexCaps, FlexLayoutTree} from "./flexLayout";
import {borderInsetOf} from "./flexStyle";
import type {FlexContainerStyle, FlexScrollStyle, FlexSizeStyle} from "./flexStyle";
import {SCROLLBAR_THICKNESS_UNITS} from "./scrollbarGeometry";

const UNLIMITED_UNITS = Infinity;
const NO_CONTENT_UNITS = 0;
const NO_BAR_UNITS = 0;
const AXIS_COUNT = 2;
const NOT_FROZEN = 0;
const FROZEN = 1;

function capsFitOn(size: FlexSizeStyle, scroll: FlexScrollStyle | undefined, axis: Axis): boolean {
    return modeOn(size, axis) === "fit" && scrollsOn(scroll, axis);
}

function shrunkSizeOn(size: FlexSizeStyle, scroll: FlexScrollStyle | undefined, axis: Axis, shrunkInner: number, around: number): number {
    return fitSizeOn(size, axis, capsFitOn(size, scroll, axis) ? NO_CONTENT_UNITS : shrunkInner, around);
}

function scrollsBothWithAutoBars(scroll: FlexScrollStyle | undefined): boolean {
    return scroll !== undefined && scroll.scrollbar === "auto" && scroll.horizontalScrollEnabled && scroll.verticalScrollEnabled;
}

export class FlexScrollCaps implements FlexCaps {
    private _fit: AxisArrays = axisArrays(0);
    private _extent: AxisArrays = axisArrays(0);
    private _shrunkFit: AxisArrays = axisArrays(0);
    private _shrunkStack: AxisArrays = axisArrays(0);
    private _intrinsic: AxisArrays = axisArrays(0);
    private _limit: AxisArrays = axisArrays(0);
    private _recordedLimit: AxisArrays = axisArrays(0);
    private _measuredShrunkFitY: Float64Array = new Float64Array(0);
    private _measuredIntrinsicY: Float64Array = new Float64Array(0);
    private _scratch: Float64Array = new Float64Array(0);
    private readonly _passScrolls: boolean[] = [false, false];
    private readonly _passLimit = new Float64Array(AXIS_COUNT);
    private readonly _passCapSpace = new Float64Array(AXIS_COUNT);
    private readonly _passShrinkSpace = new Float64Array(AXIS_COUNT);
    private readonly _sharers: number[] = [];
    private readonly _sharerHighs: number[] = [];
    private readonly _sharerFrozen: number[] = [];
    private _passContainer: FlexContainerStyle = DEFAULT_FLEX_CONTAINER;
    private _passMain: Axis = AXIS_Y;

    public allocate(capacity: number, fit: AxisArrays, extent: AxisArrays): void {
        this._fit = fit;
        this._extent = extent;
        if (this._shrunkFit[AXIS_X].length >= capacity) return;
        this._shrunkFit = grownAxisArrays(this._shrunkFit, capacity);
        this._shrunkStack = grownAxisArrays(this._shrunkStack, capacity);
        this._intrinsic = grownAxisArrays(this._intrinsic, capacity);
        this._limit = grownAxisArrays(this._limit, capacity);
        this._recordedLimit = grownAxisArrays(this._recordedLimit, capacity);
        this._measuredShrunkFitY = grownColumn(this._measuredShrunkFitY, capacity);
        this._measuredIntrinsicY = grownColumn(this._measuredIntrinsicY, capacity);
        this._scratch = new Float64Array(capacity);
    }

    public remap(previousNodeOf: Int32Array, count: number): void {
        const scratch = this._scratch;
        remapAxisArrays(this._shrunkFit, scratch, previousNodeOf, count);
        remapAxisArrays(this._shrunkStack, scratch, previousNodeOf, count);
        remapAxisArrays(this._intrinsic, scratch, previousNodeOf, count);
        remapAxisArrays(this._limit, scratch, previousNodeOf, count);
        remapAxisArrays(this._recordedLimit, scratch, previousNodeOf, count);
        remapColumn(this._measuredShrunkFitY, scratch, previousNodeOf, count);
        remapColumn(this._measuredIntrinsicY, scratch, previousNodeOf, count);
    }

    public restoreMeasured(node: number): void {
        this._shrunkFit[AXIS_Y][node] = this._measuredShrunkFitY[node];
        this._intrinsic[AXIS_Y][node] = this._measuredIntrinsicY[node];
    }

    public limitChanged(node: number): boolean {
        for (const axis of AXES) {
            if (this._limit[axis][node] !== this._recordedLimit[axis][node]) return true;
        }
        return false;
    }

    public recordLimit(node: number): void {
        for (const axis of AXES) this._recordedLimit[axis][node] = this._limit[axis][node];
    }

    public restoreLimit(node: number): void {
        for (const axis of AXES) this._limit[axis][node] = this._recordedLimit[axis][node];
    }

    public measure(tree: FlexLayoutTree, node: number, axis: Axis, content: number, around: number): void {
        const container = tree.containers[node] ?? DEFAULT_FLEX_CONTAINER;
        const alongMain = mainAxisOf(container) === axis;
        const shrunkFit = this._shrunkFit[axis], subtreeEnd = tree.subtreeEnd;
        let stack = 0, inFlow = 0;
        for (let child = node + 1; child < subtreeEnd[node]; child = subtreeEnd[child]) {
            if (tree.offsets[child] !== undefined) continue;
            stack = alongMain ? stack + shrunkFit[child] : Math.max(stack, shrunkFit[child]);
            inFlow++;
        }
        if (alongMain && inFlow > 1) stack += container.gap * (inFlow - 1);
        this._shrunkStack[axis][node] = stack;
        this._intrinsic[axis][node] = content;
        const scale = tree.relativeScales[node];
        shrunkFit[node] = shrunkSizeOn(tree.sizes[node] ?? DEFAULT_FLEX_SIZE, tree.scrolls[node], axis, Math.max(stack, content) * scale, around * scale);
        if (axis !== AXIS_Y) return;
        this._measuredShrunkFitY[node] = shrunkFit[node];
        this._measuredIntrinsicY[node] = content;
    }

    public rewrap(tree: FlexLayoutTree, node: number, lines: number, around: number): boolean {
        this._intrinsic[AXIS_Y][node] = lines;
        const scale = tree.relativeScales[node];
        const shrunk = shrunkSizeOn(tree.sizes[node] ?? DEFAULT_FLEX_SIZE, tree.scrolls[node], AXIS_Y, Math.max(this._shrunkStack[AXIS_Y][node], lines) * scale, around * scale);
        if (shrunk === this._shrunkFit[AXIS_Y][node]) return false;
        this._shrunkFit[AXIS_Y][node] = shrunk;
        return true;
    }

    public unlimit(node: number): void {
        this._limit[AXIS_X][node] = UNLIMITED_UNITS;
        this._limit[AXIS_Y][node] = UNLIMITED_UNITS;
    }

    public rescale(node: number, scale: number): void {
        this._limit[AXIS_X][node] /= scale;
        this._limit[AXIS_Y][node] /= scale;
    }

    public beginChildren(tree: FlexLayoutTree, node: number, container: FlexContainerStyle, scroll: FlexScrollStyle | undefined, visibleMain: number, visibleCross: number): void {
        const main = mainAxisOf(container);
        this._passContainer = container;
        this._passMain = main;
        this.beginAxis(tree, node, scroll, main, visibleMain);
        this.beginAxis(tree, node, scroll, crossOf(main), visibleCross);
    }

    public preferred(tree: FlexLayoutTree, child: number, axis: Axis): number {
        const limit = this._passLimit[axis];
        this._limit[axis][child] = limit;
        const bar = axis === this._passMain && tree.offsets[child] === undefined ? this.autoBarOn(tree, child, axis) : NO_BAR_UNITS;
        return bar === NO_BAR_UNITS ? this.boundedFit(tree, child, axis, limit) : this.grownFit(tree, child, axis, bar, limit);
    }

    public limited(tree: FlexLayoutTree, child: number, axis: Axis, extent: number): number {
        const size = tree.sizes[child] ?? DEFAULT_FLEX_SIZE;
        const shrunk = this._shrunkFit[axis][child];
        if (modeOn(size, axis) !== "fit" || shrunk >= this._fit[axis][child]) return extent;
        const space = capsFitOn(size, tree.scrolls[child], axis) ? this._passCapSpace[axis] : this._passShrinkSpace[axis];
        return Math.max(shrunk, Math.min(extent, space));
    }

    public shrunkMainSum(tree: FlexLayoutTree, inFlow: readonly number[], nonFillSum: number, space: number): number {
        const main = this._passMain;
        if (this._passScrolls[main]) return nonFillSum;
        const extent = this._extent[main], shrunkFit = this._shrunkFit[main], sharers = this._sharers, highs = this._sharerHighs;
        sharers.length = 0;
        highs.length = 0;
        let rigidSum = nonFillSum, fillMinSum = 0;
        for (const child of inFlow) {
            const size = tree.sizes[child] ?? DEFAULT_FLEX_SIZE;
            if (modeOn(size, main) === "fill") fillMinSum += minOn(size, main);
            else if (shrunkFit[child] < extent[child]) {
                sharers.push(child);
                highs.push(extent[child]);
                rigidSum -= extent[child];
            }
        }
        if (sharers.length === 0) return nonFillSum;
        this.shareEqually(extent, shrunkFit, space - rigidSum - fillMinSum);
        let sharedSum = 0;
        for (const child of sharers) sharedSum += extent[child];
        return rigidSum + sharedSum;
    }

    public settleCross(tree: FlexLayoutTree, child: number): void {
        const cross = crossOf(this._passMain);
        if (this._passContainer.align === "stretch") return;
        const bar = this.autoBarOn(tree, child, cross);
        if (bar === NO_BAR_UNITS) return;
        this._extent[cross][child] = this.limited(tree, child, cross, this.grownFit(tree, child, cross, bar, this._passLimit[cross]));
    }

    private shareEqually(extent: Float64Array, shrunkFit: Float64Array, freeSpace: number): void {
        const sharers = this._sharers, highs = this._sharerHighs, frozen = this._sharerFrozen;
        frozen.length = sharers.length;
        frozen.fill(NOT_FROZEN);
        for (; ;) {
            let frozenSum = 0, unfrozen = 0;
            for (let k = 0; k < sharers.length; k++) {
                if (frozen[k] === FROZEN) frozenSum += extent[sharers[k]];
                else unfrozen++;
            }
            if (unfrozen === 0) return;
            const target = Math.max(0, freeSpace - frozenSum) / unfrozen;
            let violation = 0;
            for (let k = 0; k < sharers.length; k++) {
                if (frozen[k] === FROZEN) continue;
                const clamped = Math.max(shrunkFit[sharers[k]], Math.min(target, highs[k]));
                extent[sharers[k]] = clamped;
                violation += clamped - target;
            }
            if (violation === 0) return;
            let froze = false;
            for (let k = 0; k < sharers.length; k++) {
                if (frozen[k] === FROZEN) continue;
                const clamped = extent[sharers[k]];
                if (violation > 0 ? clamped <= target : clamped >= target) continue;
                frozen[k] = FROZEN;
                froze = true;
            }
            if (!froze) return;
        }
    }

    private beginAxis(tree: FlexLayoutTree, node: number, scroll: FlexScrollStyle | undefined, axis: Axis, visible: number): void {
        const scrolls = scrollsOn(scroll, axis);
        const limit = scrolls ? visible : this.passedLimitOn(tree, node, axis);
        this._passScrolls[axis] = scrolls;
        this._passLimit[axis] = limit;
        this._passCapSpace[axis] = Math.min(visible, limit);
        this._passShrinkSpace[axis] = scrolls ? UNLIMITED_UNITS : visible;
    }

    private passedLimitOn(tree: FlexLayoutTree, node: number, axis: Axis): number {
        return modeOn(tree.sizes[node] ?? DEFAULT_FLEX_SIZE, axis) === "fixed" ? UNLIMITED_UNITS : this._limit[axis][node];
    }

    private autoBarOn(tree: FlexLayoutTree, child: number, axis: Axis): number {
        if (!scrollsBothWithAutoBars(tree.scrolls[child]) || modeOn(tree.sizes[child] ?? DEFAULT_FLEX_SIZE, axis) !== "fit") return NO_BAR_UNITS;
        const other = crossOf(axis);
        return this._extent[other][child] < this._fit[other][child] ? SCROLLBAR_THICKNESS_UNITS * tree.relativeScales[child] : NO_BAR_UNITS;
    }

    private grownFit(tree: FlexLayoutTree, child: number, axis: Axis, bar: number, limit: number): number {
        const grown = clampOn(tree.sizes[child] ?? DEFAULT_FLEX_SIZE, axis, this._fit[axis][child] + bar);
        return Math.max(this._shrunkFit[axis][child], Math.min(grown, limit));
    }

    private boundedFit(tree: FlexLayoutTree, node: number, axis: Axis, limit: number): number {
        const fit = this._fit[axis][node];
        if (fit <= limit || this._shrunkFit[axis][node] >= fit) return fit;
        const size = tree.sizes[node] ?? DEFAULT_FLEX_SIZE;
        const scroll = tree.scrolls[node];
        if (capsFitOn(size, scroll, axis)) return Math.max(this._shrunkFit[axis][node], limit);
        if (scrollsOn(scroll, axis)) return fit;
        const container = tree.containers[node] ?? DEFAULT_FLEX_CONTAINER;
        const alongMain = mainAxisOf(container) === axis;
        const subtreeEnd = tree.subtreeEnd, scale = tree.relativeScales[node];
        let stack = 0, inFlow = 0;
        for (let child = node + 1; child < subtreeEnd[node]; child = subtreeEnd[child]) {
            if (tree.offsets[child] !== undefined) continue;
            const childFit = this.boundedFit(tree, child, axis, limit / scale);
            stack = alongMain ? stack + childFit : Math.max(stack, childFit);
            inFlow++;
        }
        if (alongMain && inFlow > 1) stack += container.gap * (inFlow - 1);
        const around = paddingOn(container, borderInsetOf(tree.boxes[node]), axis) + alwaysReservedOn(scroll, axis);
        return fitSizeOn(size, axis, Math.max(stack, this._intrinsic[axis][node]) * scale, around * scale);
    }
}
