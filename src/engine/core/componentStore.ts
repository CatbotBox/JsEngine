import {ComponentType, ComponentOf} from "./component";
import type {F32Backed} from "./componentType";

export const BLOCK_SHIFT = 7;
export const BLOCK_SIZE = 1 << BLOCK_SHIFT;

const INITIAL_F32_ROWS = 8;
const F32_COLUMN_GROWTH_FACTOR = 4;
const INITIAL_BLOCK_CAPACITY = 8;

export class ComponentStore<CT extends ComponentType<any>> {
    private readonly _componentData: ComponentOf<CT>[] = [];

    private _f32: Float32Array | undefined;
    private _rowViews: Float32Array[] = [];
    private readonly _f32Width: number;

    constructor(token?: CT) {
        this._f32Width = token?.f32Width ?? 0;
        if (this._f32Width > 0) this._f32 = new Float32Array(INITIAL_F32_ROWS * this._f32Width);
    }

    public get f32Data(): Float32Array | undefined {
        return this._f32;
    }

    public get f32Width(): number {
        return this._f32Width;
    }

    private ensureF32Capacity(count: number) {
        const width = this._f32Width;
        const cur = this._f32!;
        if (count * width <= cur.length) return;
        let cap = cur.length || INITIAL_F32_ROWS * width;
        while (cap < count * width) cap *= F32_COLUMN_GROWTH_FACTOR;
        const grown = new Float32Array(cap);
        grown.set(cur);
        this._f32 = grown;
        const data = this._componentData, views = this._rowViews;
        for (let i = 0; i < data.length; i++) {
            const view = grown.subarray(i * width, i * width + width);
            views[i] = view;
            (data[i] as unknown as F32Backed).bindF32(view);
        }
        views.length = data.length;
    }

    private rowView(row: number): Float32Array {
        const views = this._rowViews;
        const cached = row < views.length ? views[row] : undefined;
        if (cached !== undefined) return cached;
        const offset = row * this._f32Width;
        const view = this._f32!.subarray(offset, offset + this._f32Width);
        views[row] = view;
        return view;
    }

    private _lastChangeStamp: number = 0;

    private _blockStamps = new Float64Array(INITIAL_BLOCK_CAPACITY);

    public get lastChangeStamp(): number {
        return this._lastChangeStamp;
    }

    public set lastChangeStamp(value: number) {
        if (this._lastChangeStamp > value) return;
        this._lastChangeStamp = value;
        this._blockStamps.fill(value, 0, this.blockCount);
    }

    public get blockCount(): number {
        return (this._componentData.length + BLOCK_SIZE - 1) >> BLOCK_SHIFT;
    }

    private ensureBlocks(count: number) {
        if (count <= this._blockStamps.length) return;
        let cap = this._blockStamps.length || INITIAL_BLOCK_CAPACITY;
        while (cap < count) cap *= 2;
        const grown = new Float64Array(cap);
        grown.set(this._blockStamps);
        this._blockStamps = grown;
    }

    public markBlockAt(index: number, stamp: number) {
        const b = index >> BLOCK_SHIFT;
        this.ensureBlocks(b + 1);
        if (this._blockStamps[b] < stamp) this._blockStamps[b] = stamp;
        if (this._lastChangeStamp < stamp) this._lastChangeStamp = stamp;
    }

    public blockChangedSince(b: number, since: number): boolean {
        return this._blockStamps[b] >= since;
    }

    public swapValues(indexA: number, indexB: number) {
        const data = this._componentData;
        const temp = data[indexA];
        data[indexA] = data[indexB];
        data[indexB] = temp;
        const width = this._f32Width;
        if (width > 0) {
            const f = this._f32!;
            const a = indexA * width, b = indexB * width;
            for (let k = 0; k < width; k++) {
                const t = f[a + k];
                f[a + k] = f[b + k];
                f[b + k] = t;
            }
            (data[indexA] as unknown as F32Backed).bindF32(this.rowView(indexA));
            (data[indexB] as unknown as F32Backed).bindF32(this.rowView(indexB));
        }
    }

    public add(component: ComponentOf<CT>, stamp: number) {
        const index = this._componentData.length;
        if (this._f32Width > 0) {
            this.ensureF32Capacity(index + 1);
        }
        this._componentData.push(component);
        if (this._f32Width > 0) {
            const off = index * this._f32Width;
            const backed = component as unknown as F32Backed;
            backed.writeF32(this._f32!, off);
            backed.bindF32(this.rowView(index));
        }
        this.markBlockAt(index, stamp);
    }

    public addFrom(source: ComponentStore<CT>, row: number, stamp: number) {
        const index = this._componentData.length;
        const component = source._componentData[row];
        const width = this._f32Width;
        if (width > 0) this.ensureF32Capacity(index + 1);
        this._componentData.push(component);
        if (width > 0) {
            const dst = this._f32!, src = source._f32!;
            const off = index * width, srcOff = row * width;
            for (let k = 0; k < width; k++) dst[off + k] = src[srcOff + k];
            (component as unknown as F32Backed).bindF32(this.rowView(index));
        }
        this.markBlockAt(index, stamp);
    }

    public moveValue(from: number, to: number) {
        const data = this._componentData;
        const component = data[from];
        data[to] = component;
        const width = this._f32Width;
        if (width > 0) {
            const f = this._f32!;
            const a = from * width, b = to * width;
            for (let k = 0; k < width; k++) f[b + k] = f[a + k];
            (component as unknown as F32Backed).bindF32(this.rowView(to));
        }
        this.markBlockAt(to, this._blockStamps[from >> BLOCK_SHIFT]);
    }

    public detachAt(index: number) {
        if (this._f32Width > 0) (this._componentData[index] as unknown as F32Backed).detachF32();
    }

    public dropLast() {
        this._componentData.pop();
    }

    public removeAll(stamp: number) {
        if (this._f32Width > 0) {
            const data = this._componentData;
            for (let i = 0; i < data.length; i++) (data[i] as unknown as F32Backed).detachF32();
        }
        this._componentData.length = 0;
        this._blockStamps.fill(0);
        this._lastChangeStamp = stamp;
    }

    public get(index: number): ComponentOf<CT> {
        return this._componentData[index];
    }

    public set(index: number, value: ComponentOf<CT>, stamp: number) {
        const old = this._componentData[index];
        this._componentData[index] = value;
        if (this._f32Width > 0) {
            const off = index * this._f32Width;
            if (old !== undefined && old !== value) (old as unknown as F32Backed).detachF32();
            const backed = value as unknown as F32Backed;
            backed.writeF32(this._f32!, off);
            backed.bindF32(this.rowView(index));
        }
        this.markBlockAt(index, stamp);
    }
}
