import type {BlueprintValueType} from "../../engine/blueprints/blueprintValues";
import {BlueprintLines} from "./blueprintLines";
import {BlueprintNames, identifierFrom, lowerFirst} from "./blueprintNames";
import type {BlueprintExpression, BlueprintFieldOwner, BlueprintPass} from "./blueprintNodeDefinition";

export type RowMode = "read" | "write" | "optional";

export interface RowEntry {
    readonly key: string;
    readonly owner: BlueprintFieldOwner;
    mode: RowMode;
    readonly readFields: Map<string, BlueprintValueType>;
    componentType: string | undefined;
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
    public usesEntity = false;
    public readonly idleConditions: string[] = [];
    private readonly keys = new BlueprintNames([ENTITY_ROW_KEY]);
    private readonly scopes: Map<string, BlueprintExpression>[] = [];

    public constructor(public readonly pass: BlueprintPass) {
    }

    public get hasEvents(): boolean {
        return this.events.length > 0;
    }

    public get rowsHaveEntity(): boolean {
        return this.pass === "begin" || this.usesEntity;
    }

    public row(owner: BlueprintFieldOwner): RowEntry {
        const known = this.rows.get(owner.name);
        if (known !== undefined) return known;
        const entry: RowEntry = {key: this.keys.claim(identifierFrom(lowerFirst(owner.name))), owner, mode: owner.present ? "read" : "optional", readFields: new Map(), componentType: undefined};
        this.rows.set(owner.name, entry);
        return entry;
    }

    public entriesIn(mode: RowMode): RowEntry[] {
        return [...this.rows.values()].filter(entry => entry.mode === mode);
    }

    public inScope(body: () => void): void {
        this.scopes.push(new Map());
        try {
            body();
        } finally {
            this.scopes.pop();
        }
    }

    public give(outputKey: string, expression: BlueprintExpression): void {
        const scope = this.scopes[this.scopes.length - 1];
        if (scope === undefined) throw new Error(`${outputKey} was given outside an event's execution path`);
        scope.set(outputKey, expression);
    }

    public given(outputKey: string): BlueprintExpression | undefined {
        for (let index = this.scopes.length - 1; index >= 0; index--) {
            const found = this.scopes[index].get(outputKey);
            if (found !== undefined) return found;
        }
        return undefined;
    }
}
