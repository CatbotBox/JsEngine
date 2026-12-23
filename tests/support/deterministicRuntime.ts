import {Mulberry32Random} from "../../src/engine/math/randomSource";

export class DeterministicRuntime {
    private readonly realNow = performance.now;
    private readonly realRandom = Math.random;
    private clockMs = 0;

    public install(seed: number): void {
        this.clockMs = 0;
        const random = new Mulberry32Random(seed);
        Object.defineProperty(performance, "now", {value: () => this.clockMs, configurable: true, writable: true});
        Math.random = () => random.next();
    }

    public advance(ms: number): void {
        this.clockMs += ms;
    }

    public restore(): void {
        Object.defineProperty(performance, "now", {value: this.realNow, configurable: true, writable: true});
        Math.random = this.realRandom;
    }
}
