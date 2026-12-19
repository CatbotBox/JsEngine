import {Mulberry32Random} from "../math/randomSource";

const SIGNED_SPAN = 2;

export class Dice {
    private readonly _source: Mulberry32Random;

    public constructor(seed: number) {
        this._source = new Mulberry32Random(seed);
    }

    public below(count: number): number {
        return Math.floor(this._source.next() * count);
    }

    public upTo(max: number): number {
        return this.below(max + 1);
    }

    public signedUpTo(max: number): number {
        return this.upTo(max * SIGNED_SPAN) - max;
    }

    public chance(probability: number): boolean {
        return this._source.next() < probability;
    }

    public pick<T>(values: readonly T[]): T {
        return values[this.below(values.length)];
    }
}
