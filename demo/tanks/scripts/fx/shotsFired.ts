import {Resource} from "@jsengine/engine/core";

const NO_SHOTS = 0;

export class ShotsFired extends Resource {
    public readonly xs: number[] = [];
    public readonly ys: number[] = [];

    public get count(): number {
        return this.xs.length;
    }

    public record(x: number, y: number): void {
        this.xs.push(x);
        this.ys.push(y);
    }

    public clear(): void {
        this.xs.length = this.ys.length = NO_SHOTS;
    }
}
