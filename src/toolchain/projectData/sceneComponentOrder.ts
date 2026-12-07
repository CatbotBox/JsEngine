import type {ComponentSchemaRegistry, SceneFieldValues} from "../../engine/scene";

export type ComponentValues = {[typeName: string]: SceneFieldValues};

const UNREGISTERED = -1;

function registryIndexOf(registry: ComponentSchemaRegistry, typeName: string): number {
    const schema = registry.byName(typeName);
    return schema === undefined ? UNREGISTERED : registry.indexOf(schema);
}

export function withComponentInRegistryOrder(registry: ComponentSchemaRegistry, components: ComponentValues, typeName: string, values: SceneFieldValues): ComponentValues {
    if (Object.hasOwn(components, typeName)) return {...components, [typeName]: values};
    const index = registryIndexOf(registry, typeName);
    const names = Object.keys(components);
    const before = names.findIndex(name => registryIndexOf(registry, name) > index);
    const at = before < 0 ? names.length : before;
    const ordered: ComponentValues = {};
    names.slice(0, at).forEach(name => ordered[name] = components[name]);
    ordered[typeName] = values;
    names.slice(at).forEach(name => ordered[name] = components[name]);
    return ordered;
}

export function withoutComponent(components: ComponentValues, typeName: string): ComponentValues {
    const remaining: ComponentValues = {};
    for (const [name, values] of Object.entries(components)) if (name !== typeName) remaining[name] = values;
    return remaining;
}
