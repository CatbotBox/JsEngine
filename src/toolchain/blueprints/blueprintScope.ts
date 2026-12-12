import type {BlueprintDocument} from "../../engine/blueprints/blueprintDocument";
import type {BlueprintValueType} from "../../engine/blueprints/blueprintValues";
import type {BlueprintCatalog, BlueprintCatalogField, BlueprintCatalogType} from "./blueprintCatalog";
import type {BlueprintFieldOwner} from "./blueprintNodeDefinition";

export type ScopeType =
    | {readonly kind: "own"; readonly owner: BlueprintFieldOwner; readonly fields: ReadonlyMap<string, BlueprintCatalogField>}
    | {readonly kind: "catalog"; readonly owner: BlueprintFieldOwner; readonly type: BlueprintCatalogType};

export class BlueprintScope {
    public readonly ownName: string;
    public readonly ownOwner: BlueprintFieldOwner;
    public readonly variables: ReadonlyMap<string, BlueprintCatalogField>;
    private readonly required: ReadonlySet<string>;

    public constructor(public readonly document: BlueprintDocument, public readonly catalog: BlueprintCatalog, public readonly path: string) {
        this.ownName = document.component.name;
        this.ownOwner = {name: this.ownName, role: "component", source: undefined, present: true};
        this.variables = new Map(document.variables.map(variable => [variable.name, {key: variable.name, kind: variable.type, type: variable.type}]));
        this.required = new Set(document.component.requires);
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

    public variableType(name: string): BlueprintValueType | undefined {
        return this.variables.get(name)?.type;
    }
}
