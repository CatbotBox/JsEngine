import type {BlueprintValueType} from "../../engine/blueprints/blueprintValues";
import {BlueprintLines} from "./blueprintLines";
import {BlueprintNames, identifierFrom, lowerFirst} from "./blueprintNames";
import type {BlueprintFieldOwner, BlueprintPass} from "./blueprintNodeDefinition";

export type RowMode = "read" | "write" | "optional";

export interface RowEntry {
    readonly key: string;
    readonly owner: BlueprintFieldOwner;
    mode: RowMode;
    readonly readFields: Map<string, BlueprintValueType>;
}

export const ENTITY_ROW_KEY = "entity";
export const ROW_PARAMETER = "row";

export class PassEmitter {
    public readonly lines = new BlueprintLines();
    public readonly rows = new Map<string, RowEntry>();
    public readonly events: string[] = [];
    public writes = false;
    public wroteKnown = false;
    public runsEveryFrame = false;
    public readonly idleConditions: string[] = [];
    private readonly keys = new BlueprintNames([ENTITY_ROW_KEY]);

    public constructor(public readonly pass: BlueprintPass) {
    }

    public get hasEvents(): boolean {
        return this.events.length > 0;
    }

    public row(owner: BlueprintFieldOwner): RowEntry {
        const known = this.rows.get(owner.name);
        if (known !== undefined) return known;
        const entry: RowEntry = {key: this.keys.claim(identifierFrom(lowerFirst(owner.name))), owner, mode: owner.present ? "read" : "optional", readFields: new Map()};
        this.rows.set(owner.name, entry);
        return entry;
    }

    public entriesIn(mode: RowMode): RowEntry[] {
        return [...this.rows.values()].filter(entry => entry.mode === mode);
    }
}
