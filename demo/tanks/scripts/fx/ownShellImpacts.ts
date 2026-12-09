import {Resource} from "@jsengine/engine/core";

const NEW_AGE_MS = 0;
const NONE_KEPT = 0;

export class OwnShellImpacts extends Resource {
    public readonly xs: number[] = [];
    public readonly ys: number[] = [];
    public readonly agesMs: number[] = [];

    public get count(): number {
        return this.xs.length;
    }

    public record(x: number, y: number): void {
        this.xs.push(x);
        this.ys.push(y);
        this.agesMs.push(NEW_AGE_MS);
    }

    public age(elapsedMs: number, keepMs: number): void {
        let kept = NONE_KEPT;
        for (let index = 0; index < this.xs.length; index++) {
            const ageMs = this.agesMs[index] + elapsedMs;
            if (ageMs > keepMs) continue;
            this.xs[kept] = this.xs[index];
            this.ys[kept] = this.ys[index];
            this.agesMs[kept] = ageMs;
            kept++;
        }
        this.xs.length = this.ys.length = this.agesMs.length = kept;
    }

    public takeNear(x: number, y: number, reachUnits: number): boolean {
        for (let index = 0; index < this.xs.length; index++) {
            if (Math.abs(this.xs[index] - x) > reachUnits || Math.abs(this.ys[index] - y) > reachUnits) continue;
            this.removeAt(index);
            return true;
        }
        return false;
    }

    private removeAt(index: number): void {
        const last = this.xs.length - 1;
        this.xs[index] = this.xs[last];
        this.ys[index] = this.ys[last];
        this.agesMs[index] = this.agesMs[last];
        this.xs.length = this.ys.length = this.agesMs.length = last;
    }
}
