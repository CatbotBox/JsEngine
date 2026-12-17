import {systemFailure} from "../../engine/core/debugWorld";
import type {System} from "../../engine/core";
import type {EditorBlueprintSource} from "../editorProtocol";

export type BlueprintSourceOf = (system: System) => EditorBlueprintSource | undefined;

export interface BlueprintFailureSources {
    sourceIn(args: readonly unknown[]): EditorBlueprintSource | undefined;
}

function noBlueprintSource(): undefined {
    return undefined;
}

export const NO_BLUEPRINT_FAILURES: BlueprintFailureSources = {sourceIn: noBlueprintSource};

export class BlueprintFailures implements BlueprintFailureSources {
    private readonly sources = new WeakMap<object, EditorBlueprintSource>();

    public constructor(private readonly sourceOf: BlueprintSourceOf = noBlueprintSource) {
    }

    public failure(system: System, error: unknown): Error {
        const failure = systemFailure(system.constructor.name, error);
        const source = this.sourceOf(system);
        if (source !== undefined) this.sources.set(failure, source);
        return failure;
    }

    public sourceIn(args: readonly unknown[]): EditorBlueprintSource | undefined {
        for (const argument of args) {
            const source = typeof argument === "object" && argument !== null ? this.sources.get(argument) : undefined;
            if (source !== undefined) return source;
        }
        return undefined;
    }
}
