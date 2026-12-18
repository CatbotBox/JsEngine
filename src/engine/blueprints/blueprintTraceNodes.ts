import type {Entity} from "../core/entity";
import type {BlueprintTraceValue} from "./blueprintTraceValues";

export interface BlueprintNodeSnapshot {
    readonly id: string;
    readonly runs: number;
    readonly values: Readonly<Record<string, BlueprintTraceValue>>;
}

export interface BlueprintGraphSnapshot {
    readonly graph: string;
    readonly tick: number;
    readonly entity: Entity | null;
    readonly nodes: readonly BlueprintNodeSnapshot[];
    readonly hitBreakpoint: string | undefined;
}

const NO_RUNS = 0;

export class BlueprintNodeTrace {
    public runs = NO_RUNS;
    public readonly values = new Map<string, BlueprintTraceValue>();

    public constructor(public readonly id: string) {
    }

    public snapshot(): BlueprintNodeSnapshot {
        return {id: this.id, runs: this.runs, values: Object.fromEntries(this.values)};
    }
}
