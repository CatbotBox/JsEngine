import type {BlueprintNodeDefinition, NodeSetup} from "./blueprintNodeDefinition";

export type SettingKind = "field" | "variable" | "component" | "components" | "flag" | "action" | "scene" | "count" | "function" | "graphFunction" | "eventName" | "raisedEvent";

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

    public projectFunction(setting: string): undefined {
        return this.found(setting, "function");
    }

    public graphFunction(setting: string): undefined {
        return this.found(setting, "graphFunction");
    }

    public functionInputs(): undefined {
        return undefined;
    }

    public functionOutputs(): undefined {
        return undefined;
    }

    public customEvent(setting: string): undefined {
        return this.found(setting, "eventName");
    }

    public raisedEvent(setting: string): undefined {
        return this.found(setting, "raisedEvent");
    }

    public entityFilter(withSetting: string, withoutSetting: string, includeDisabledSetting: string): undefined {
        this.found(withSetting, "components");
        this.found(withoutSetting, "components");
        return this.found(includeDisabledSetting, "flag");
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
