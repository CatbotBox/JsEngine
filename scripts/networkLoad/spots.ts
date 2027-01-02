import {Random} from "../../src/engine/math";
import type {Spot} from "./loadScenario";

export function spotIn(halfSizeUnits: number, seed: number): Spot {
    const random = new Random(seed);
    return {x: random.between(-halfSizeUnits, halfSizeUnits), y: random.between(-halfSizeUnits, halfSizeUnits)};
}
