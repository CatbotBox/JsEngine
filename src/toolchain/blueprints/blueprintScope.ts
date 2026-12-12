import type {BlueprintDocument} from "../../engine/blueprints/blueprintDocument";
import type {BlueprintValueType} from "../../engine/blueprints/blueprintValues";
import {Component} from "../../engine/core/component";
import type {BlueprintCatalog, BlueprintCatalogField, BlueprintCatalogType} from "./blueprintCatalog";
import {BlueprintNames} from "./blueprintNames";
import type {BlueprintFieldOwner} from "./blueprintNodeDefinition";

const PROTOTYPE_KEY = "__proto__";

export const RESERVED_VARIABLE_NAMES: ReadonlySet<string> = new Set([...Object.getOwnPropertyNames(Component.prototype), PROTOTYPE_KEY]);

export type ScopeType =
    | {readonly kind: "own"; readonly owner: BlueprintFieldOwner; readonly fields: ReadonlyMap<string, BlueprintCatalogField>}
    | {readonly kind: "catalog"; readonly owner: BlueprintFieldOwner; readonly type: BlueprintCatalogType};

export class BlueprintScope {
    public readonly ownName: string;
    public readonly ownOwner: BlueprintFieldOwner;
    public readonly variables: ReadonlyMap<string, BlueprintCatalogField>;
    private readonly required: ReadonlySet<string>;
    private readonly ownFieldNames: BlueprintNames;

    public constructor(public readonly document: BlueprintDocument, public readonly catalog: BlueprintCatalog, public readonly path: string) {
        this.ownName = document.component.name;
        this.ownOwner = {name: this.ownName, role: "component", source: undefined, present: true};
        this.variables = new Map(document.variables.map(variable => [variable.name, {key: variable.name, kind: variable.type, type: variable.type}]));
        this.required = new Set(document.component.requires);
        this.ownFieldNames = new BlueprintNames([...RESERVED_VARIABLE_NAMES, ...this.variables.keys()]);
    }

    public type(name: string): ScopeType | undefined {
        if (name === this.ownName) return {kind: "own", owner: this.ownOwner, fields: this.variables};
        const type = this.catalog.types.get(name);
        if (type === undefined) return undefined;
        const present = type.role === "component" && this.required.has(name);
        return {kind: "catalog", owner: {name, role: type.role, source: type.source, present}, type};
    }

    public typeNames(): string[] {
        return [this.ownName, ...[...this.catalog.types.keys()].filter(name => name !== this.ownName)];
    }

    public componentNames(): string[] {
        return this.typeNames().filter(name => name === this.ownName || this.catalog.types.get(name)?.role === "component");
    }

    public variableType(name: string): BlueprintValueType | undefined {
        return this.variables.get(name)?.type;
    }

    public claimOwnFieldKey(hint: string): string {
        return this.ownFieldNames.claim(hint);
    }
}
