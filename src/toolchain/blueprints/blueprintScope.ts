import type {BlueprintDocument, BlueprintFunction} from "../../engine/blueprints/blueprintDocument";
import type {BlueprintAssetType, BlueprintValueType} from "../../engine/blueprints/blueprintValues";
import {Component} from "../../engine/core/component";
import {variableFieldOf} from "./blueprintCatalog";
import type {BlueprintCatalog, BlueprintCatalogField, BlueprintCatalogType} from "./blueprintCatalog";
import {customEventDeclarers, declaredCustomEvents} from "./blueprintCustomEvents";
import type {CustomEvent} from "./blueprintCustomEvents";
import {functionBodiesOf, graphModuleNames} from "./blueprintGraphBodies";
import type {EventGraphBody, FunctionBody} from "./blueprintGraphBodies";
import {BlueprintNames} from "./blueprintNames";
import type {BlueprintFieldOwner, BlueprintFieldReference} from "./blueprintNodeDefinition";

const PROTOTYPE_KEY = "__proto__";

export const RESERVED_VARIABLE_NAMES: ReadonlySet<string> = new Set([...Object.getOwnPropertyNames(Component.prototype), PROTOTYPE_KEY]);

export type ScopeType =
    | {readonly kind: "own"; readonly owner: BlueprintFieldOwner; readonly fields: ReadonlyMap<string, BlueprintCatalogField>}
    | {readonly kind: "catalog"; readonly owner: BlueprintFieldOwner; readonly type: BlueprintCatalogType};

export interface OwnAssetField {
    readonly key: string;
    readonly type: BlueprintAssetType;
    readonly path: string;
}

export class BlueprintScope {
    public readonly ownName: string;
    public readonly ownOwner: BlueprintFieldOwner;
    public readonly variables: ReadonlyMap<string, BlueprintCatalogField>;
    public readonly functions: ReadonlyMap<string, BlueprintFunction>;
    public readonly moduleNames: ReadonlySet<string>;
    public readonly customEvents: ReadonlyMap<string, CustomEvent>;
    public readonly customEventDeclarers: ReadonlyMap<string, string>;
    public readonly eventGraph: EventGraphBody;
    public readonly functionBodies: readonly FunctionBody[];
    private readonly required: ReadonlySet<string>;
    private readonly ownFieldNames: BlueprintNames;
    private readonly declaredAssetFields: OwnAssetField[] = [];

    public constructor(public readonly document: BlueprintDocument, public readonly catalog: BlueprintCatalog, public readonly path: string) {
        this.ownName = document.component.name;
        this.ownOwner = {name: this.ownName, role: "component", source: undefined, present: true};
        this.variables = new Map(document.variables.map(variable => [variable.name, variableFieldOf(variable)]));
        this.required = new Set(document.component.requires);
        this.ownFieldNames = new BlueprintNames([...RESERVED_VARIABLE_NAMES, ...this.variables.keys()]);
        this.functions = new Map(document.functions.map(each => [each.name, each]));
        this.moduleNames = graphModuleNames(document);
        this.customEvents = declaredCustomEvents(document.nodes, this.moduleNames);
        this.customEventDeclarers = customEventDeclarers(document.nodes);
        this.eventGraph = {kind: "events", nodes: document.nodes, links: document.links};
        this.functionBodies = functionBodiesOf(document);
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

    public get ownAssetFields(): readonly OwnAssetField[] {
        return this.declaredAssetFields;
    }

    public declareOwnAssetField(keyHint: string, type: BlueprintAssetType, path: string): BlueprintFieldReference {
        const key = this.ownFieldNames.claim(keyHint);
        this.declaredAssetFields.push({key, type, path});
        return {owner: this.ownOwner, key, type};
    }
}
