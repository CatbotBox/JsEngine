import type {SceneSpec} from "./scenes";

export interface ContenderResult {
    readonly name: string;
    readonly phaseMedianMs: number[];
    readonly totalMedianMs: number;
    readonly noPairsMedianMs: number;
    readonly pairsPerTick: number;
    readonly rebuildsPer100Ticks: number;
    readonly refitMeanMsOrNaN: number;
}

export interface SceneResult {
    readonly spec: SceneSpec;
    readonly itemCount: number;
    readonly ticksPerSample: number;
    readonly contenders: ContenderResult[];
}
