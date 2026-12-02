import type {Component} from "../core/component";
import type {ComponentType} from "../core/componentType";
import type {InputMap, InputMapAction} from "../input/inputMap";
import type {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import type {ComponentSchema} from "../scene/fieldSchema";
import {fnv1a32} from "./fnv1a32";
import {isInputCommandSchema} from "./inputCommand";
import {ReplicationLayout} from "./replicationLayout";
import type {ReplicatedComponentLayout} from "./replicationLayout";

export const ACTION_INPUT_COMMAND_INDEX = 0;
export const FIRST_COMPONENT_COMMAND_INDEX = 1;

const NO_SCHEMAS: readonly ComponentSchema[] = [];
const NO_ACTIONS: readonly InputMapAction[] = [];
const NO_SCHEMA_COUNT = 0;
const PART_SEPARATOR = "|";

function requireInputCommandSchema(schema: ComponentSchema): ComponentSchema {
    const label = `Input command "${schema.name}"`;
    let replicatedFieldCount = 0;
    for (const field of schema.fields) {
        if (field.replicated === undefined) continue;
        replicatedFieldCount++;
        if (field.replicated.interpolate === true) {
            throw new Error(`${label}: field "${field.key}" sets interpolate, but input commands are applied tick by tick and never interpolated`);
        }
    }
    if (replicatedFieldCount === 0) throw new Error(`${label} marks no field .replicated(), so it would send nothing; mark the fields the server reads with .replicated()`);
    return schema;
}

export function inputCommandSchemasOf(registry: ComponentSchemaRegistry | undefined): ComponentSchema[] {
    return (registry?.schemas ?? NO_SCHEMAS).filter(isInputCommandSchema);
}

function actionNamesOf(actions: readonly InputMapAction[]): string[] {
    return actions.map(action => action.name);
}

function hasActionNames(names: readonly string[], actions: readonly InputMapAction[]): boolean {
    if (names.length !== actions.length) return false;
    for (let i = 0; i < names.length; i++) {
        if (names[i] !== actions[i].name) return false;
    }
    return true;
}

export class InputCommandLayout {
    public readonly componentLayout: ReplicationLayout;
    public readonly components: readonly ReplicatedComponentLayout[];
    public readonly actionNames: readonly string[];
    public readonly canonicalText: string;
    public readonly hash: number;

    public constructor(schemas: readonly ComponentSchema[], actionNames: readonly string[]) {
        this.componentLayout = new ReplicationLayout(schemas.map(requireInputCommandSchema));
        this.components = this.componentLayout.components;
        this.actionNames = Object.freeze([...actionNames]);
        this.canonicalText = `ActionInput(${JSON.stringify(this.actionNames)})${PART_SEPARATOR}${this.componentLayout.canonicalText}`;
        this.hash = fnv1a32(new TextEncoder().encode(this.canonicalText));
    }

    public get actionCount(): number {
        return this.actionNames.length;
    }

    public get commandKindCount(): number {
        return FIRST_COMPONENT_COMMAND_INDEX + this.components.length;
    }

    public componentOf(type: ComponentType<Component>): ReplicatedComponentLayout | undefined {
        return this.componentLayout.componentOf(type);
    }
}

export function inputCommandLayoutOf(registry: ComponentSchemaRegistry | undefined, map: InputMap | undefined): InputCommandLayout {
    return new InputCommandLayout(inputCommandSchemasOf(registry), actionNamesOf(map?.actions ?? NO_ACTIONS));
}

export class InputCommandLayoutCache {
    private registry: ComponentSchemaRegistry | undefined;
    private schemaCount = NO_SCHEMA_COUNT;
    private actions: readonly InputMapAction[] = NO_ACTIONS;
    private layout: InputCommandLayout | undefined;

    public layoutFor(registry: ComponentSchemaRegistry | undefined, map: InputMap | undefined): InputCommandLayout {
        const schemaCount = registry?.schemas.length ?? NO_SCHEMA_COUNT;
        const actions = map?.actions ?? NO_ACTIONS;
        const cached = this.layout;
        if (cached !== undefined && registry === this.registry && schemaCount === this.schemaCount && (actions === this.actions || hasActionNames(cached.actionNames, actions))) {
            this.actions = actions;
            return cached;
        }
        const layout = new InputCommandLayout(inputCommandSchemasOf(registry), actionNamesOf(actions));
        this.registry = registry;
        this.schemaCount = schemaCount;
        this.actions = actions;
        this.layout = layout;
        return layout;
    }
}
