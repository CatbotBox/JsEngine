import type {BlueprintNodeDefinition, NodeSetup} from "./blueprintNodeDefinition";

export type SettingKind = "field" | "variable" | "component" | "action" | "scene" | "count";

class SettingKindProbe implements NodeSetup {
    public readonly kinds = new Map<string, SettingKind>();

    public field(setting: string): undefined {
        return this.found(setting, "field");
    }

    public variable(setting: string): undefined {
        return this.found(setting, "variable");
    }

    public component(setting: string): undefined {
        return this.found(setting, "component");
    }

    public createdComponent(setting: string): undefined {
        return this.found(setting, "component");
    }

    public action(setting: string): undefined {
        return this.found(setting, "action");
    }

    public scene(setting: string): undefined {
        return this.found(setting, "scene");
    }

    public count(setting: string): undefined {
        return this.found(setting, "count");
    }

    private found(setting: string, kind: SettingKind): undefined {
        this.kinds.set(setting, kind);
        return undefined;
    }
}

export function settingKindsOf(definition: BlueprintNodeDefinition): ReadonlyMap<string, SettingKind> {
    const probe = new SettingKindProbe();
    definition.pins(probe);
    return probe.kinds;
}
