import {sameBytes} from "./gpuRecordedValues";
import {regionCovers, regionsOverlap} from "./gpuWriteRegions";
import type {GpuWriteRegion} from "./gpuWriteRegions";

interface PlacedWrite {
    readonly key: string;
    readonly region: GpuWriteRegion;
}

export const MAX_RECORDED_WRITES = 4096;
export const MAX_RECORDED_WRITE_BYTES = 32 * 1024 * 1024;

export class GpuWriteWindow {
    private readonly writes = new Map<string, Uint8Array>();
    private readonly placed = new Map<string, PlacedWrite[]>();
    private recordedBytes = 0;
    private _provable = true;
    private disjoint = true;

    public constructor(private sharedOrNone: GpuWriteWindow | undefined) {
    }

    public get provable(): boolean {
        return this._provable;
    }

    public record(key: string, region: GpuWriteRegion, data: Uint8Array): void {
        if (!this._provable) return;
        const previous = this.writes.get(key);
        if (previous === undefined) this.place(key, region);
        else this.forget(key);
        const candidate = previous ?? this.sharedOrNone?.writes.get(key);
        const bytes = candidate !== undefined && sameBytes(candidate, data) ? candidate : data.slice();
        this.writes.set(key, bytes);
        this.recordedBytes += bytes.byteLength;
        if (this.writes.size > MAX_RECORDED_WRITES || this.recordedBytes > MAX_RECORDED_WRITE_BYTES) this.markUnprovable();
    }

    public markUnprovable(): void {
        this._provable = false;
        this.writes.clear();
        this.placed.clear();
        this.recordedBytes = 0;
    }

    public close(): void {
        this.sharedOrNone = undefined;
        this.placed.clear();
    }

    public repeats(presented: GpuWriteWindow): boolean {
        if (!this._provable || !presented._provable) return false;
        return presented.disjoint ? this.writesAlreadyIn(presented) : this.sameWritesAs(presented);
    }

    private writesAlreadyIn(presented: GpuWriteWindow): boolean {
        for (const [key, bytes] of this.writes) {
            const shown = presented.writes.get(key);
            if (shown === undefined || !sameBytes(shown, bytes)) return false;
        }
        return true;
    }

    private sameWritesAs(presented: GpuWriteWindow): boolean {
        if (this.writes.size !== presented.writes.size) return false;
        const shown = presented.writes.entries();
        for (const [key, bytes] of this.writes) {
            const [shownKey, shownBytes] = shown.next().value as [string, Uint8Array];
            if (shownKey !== key || !sameBytes(shownBytes, bytes)) return false;
        }
        return true;
    }

    private place(key: string, region: GpuWriteRegion): void {
        const placed = this.placed.get(region.resource) ?? [];
        let kept = 0;
        for (const other of placed) {
            if (regionCovers(region, other.region)) {
                this.forget(other.key);
                continue;
            }
            if (regionsOverlap(region, other.region)) this.disjoint = false;
            placed[kept++] = other;
        }
        placed.length = kept;
        placed.push({key, region});
        this.placed.set(region.resource, placed);
    }

    private forget(key: string): void {
        const bytes = this.writes.get(key);
        if (bytes === undefined) return;
        this.writes.delete(key);
        this.recordedBytes -= bytes.byteLength;
    }
}
