import {SchemaChangeCollector} from "./schemaChanges";
import type {SchemaChange} from "./schemaChanges";

export interface SkippedComponentType {
    readonly typeName: string;
    readonly entityCount: number;
}

export interface SceneSaveReport {
    readonly skippedComponentTypes: readonly SkippedComponentType[];
    readonly danglingEntityRefs: readonly string[];
    readonly unsavedAssets: readonly string[];
}

export interface SceneLoadReport {
    readonly skippedComponentTypes: readonly SkippedComponentType[];
    readonly skippedResourceTypes: readonly string[];
    readonly danglingEntityRefs: readonly string[];
    readonly droppedComponents: readonly string[];
    readonly changedSchemas: readonly SchemaChange[];
}

export class SkippedTypeCounter {
    private readonly counts = new Map<string, number>();

    public add(typeName: string): void {
        this.counts.set(typeName, (this.counts.get(typeName) ?? 0) + 1);
    }

    public list(): SkippedComponentType[] {
        return [...this.counts.keys()].sort().map(typeName => ({typeName, entityCount: this.counts.get(typeName)!}));
    }
}

export class LoadReportBuilder {
    public readonly skipped = new SkippedTypeCounter();
    public readonly skippedResources = new Set<string>();
    public readonly danglingEntityRefs: string[] = [];
    public readonly droppedComponents: string[] = [];
    public readonly schemaChanges = new SchemaChangeCollector();

    public build(): SceneLoadReport {
        return {
            skippedComponentTypes: this.skipped.list(),
            skippedResourceTypes: [...this.skippedResources].sort(),
            danglingEntityRefs: this.danglingEntityRefs,
            droppedComponents: this.droppedComponents,
            changedSchemas: this.schemaChanges.list(),
        };
    }
}
