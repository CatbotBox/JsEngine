const MULBERRY32_INCREMENT = 0x6D2B79F5;
const MULBERRY32_FIRST_SHIFT = 15;
const MULBERRY32_SECOND_SHIFT = 7;
const MULBERRY32_THIRD_SHIFT = 14;
const MULBERRY32_ODD_MULTIPLIER = 61;
const LOWEST_BIT = 1;
const UINT32_RANGE = 2 ** 32;

export class DeterministicRuntime {
    private readonly realNow = performance.now;
    private readonly realRandom = Math.random;
    private clockMs = 0;
    private randomState = 0;

    public install(seed: number): void {
        this.clockMs = 0;
        this.randomState = seed >>> 0;
        Object.defineProperty(performance, "now", {value: () => this.clockMs, configurable: true, writable: true});
        Math.random = () => this.nextRandom();
    }

    public advance(ms: number): void {
        this.clockMs += ms;
    }

    public restore(): void {
        Object.defineProperty(performance, "now", {value: this.realNow, configurable: true, writable: true});
        Math.random = this.realRandom;
    }

    private nextRandom(): number {
        this.randomState = (this.randomState + MULBERRY32_INCREMENT) | 0;
        let mixed = this.randomState;
        mixed = Math.imul(mixed ^ (mixed >>> MULBERRY32_FIRST_SHIFT), mixed | LOWEST_BIT);
        mixed ^= mixed + Math.imul(mixed ^ (mixed >>> MULBERRY32_SECOND_SHIFT), mixed | MULBERRY32_ODD_MULTIPLIER);
        return ((mixed ^ (mixed >>> MULBERRY32_THIRD_SHIFT)) >>> 0) / UINT32_RANGE;
    }
}
