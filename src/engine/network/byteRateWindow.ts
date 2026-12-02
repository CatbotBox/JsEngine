import {MS_PER_SECOND} from "../math/units";
export const NETWORK_STATS_WINDOW_MS = 1000;

const INITIAL_WINDOW_ENTRIES = 64;
const WINDOW_GROWTH_FACTOR = 2;
const NO_BYTES = 0;

export class ByteRateWindow {
    private timesMs = new Float64Array(INITIAL_WINDOW_ENTRIES);
    private bytes = new Float64Array(INITIAL_WINDOW_ENTRIES);
    private first = 0;
    private count = 0;
    private bytesInWindow = NO_BYTES;
    private lastTotalBytes = NO_BYTES;

    public record(nowMs: number, totalBytes: number): number {
        const added = totalBytes >= this.lastTotalBytes ? totalBytes - this.lastTotalBytes : totalBytes;
        this.lastTotalBytes = totalBytes;
        if (added > NO_BYTES) this.push(nowMs, added);
        this.dropBefore(nowMs - NETWORK_STATS_WINDOW_MS);
        return this.bytesInWindow * MS_PER_SECOND / NETWORK_STATS_WINDOW_MS;
    }

    private push(nowMs: number, added: number): void {
        if (this.count === this.timesMs.length) this.grow();
        const index = (this.first + this.count) % this.timesMs.length;
        this.timesMs[index] = nowMs;
        this.bytes[index] = added;
        this.count++;
        this.bytesInWindow += added;
    }

    private dropBefore(oldestKeptMs: number): void {
        const capacity = this.timesMs.length;
        while (this.count > 0 && this.timesMs[this.first] <= oldestKeptMs) {
            this.bytesInWindow -= this.bytes[this.first];
            this.first = (this.first + 1) % capacity;
            this.count--;
        }
        if (this.count === 0) this.bytesInWindow = NO_BYTES;
    }

    private grow(): void {
        const capacity = this.timesMs.length, grownCapacity = capacity * WINDOW_GROWTH_FACTOR;
        const timesMs = new Float64Array(grownCapacity), bytes = new Float64Array(grownCapacity);
        for (let i = 0; i < this.count; i++) {
            const index = (this.first + i) % capacity;
            timesMs[i] = this.timesMs[index];
            bytes[i] = this.bytes[index];
        }
        this.timesMs = timesMs;
        this.bytes = bytes;
        this.first = 0;
    }
}
