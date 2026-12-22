import {describeJson} from "../../engine/scene/sceneDocument";
import type {SceneJsonObject} from "../../engine/scene/sceneDocument";
import {closeMatchHint} from "../projectData/closeMatchHint";
import type {NameProblem} from "./blueprintCustomEvents";
import {settingPath} from "./blueprintNames";
import type {BlueprintFieldOwner, EntityFilter} from "./blueprintNodeDefinition";
import type {BlueprintScope, ScopeType} from "./blueprintScope";

export interface EntityFilterSettings {
    readonly withSetting: string;
    readonly withoutSetting: string;
    readonly includeDisabledSetting: string;
}

type ListPresence = "required" | "optional";

const NO_NAMES: readonly string[] = [];
const NO_COMPONENTS = 0;
const ENABLED_ONLY = false;

export function isNameList(value: unknown): value is readonly string[] {
    return Array.isArray(value) && value.every(item => typeof item === "string");
}

export function componentTypeNamed(name: string, componentUse: string, scope: BlueprintScope, problem: NameProblem): ScopeType | undefined {
    const type = scope.type(name);
    if (type?.owner.role === "component") return type;
    problem(name, type === undefined ? `no component is named ${name}${closeMatchHint(name, scope.componentNames())}` : `${name} is a resource; ${componentUse}`);
    return undefined;
}

class EntityFilterResolver {
    private found = false;

    public constructor(private readonly values: SceneJsonObject, private readonly nodeType: string, private readonly scope: BlueprintScope, private readonly report: NameProblem) {
    }

    public resolve(settings: EntityFilterSettings): EntityFilter | undefined {
        const withNames = this.names(settings.withSetting, "required");
        const withoutNames = this.names(settings.withoutSetting, "optional");
        const includeDisabled = this.flag(settings.includeDisabledSetting);
        if (withNames === undefined || withoutNames === undefined || includeDisabled === undefined) return undefined;
        if (withNames.length === NO_COMPONENTS) this.problem(settingPath(settings.withSetting), "names at least one component the entities must have");
        const withComponents = this.owners(withNames, settings.withSetting);
        const withoutComponents = this.owners(withoutNames, settings.withoutSetting);
        for (const name of new Set(withNames)) {
            if (withoutNames.includes(name)) this.problem(name, `${name} is in both ${settings.withSetting} and ${settings.withoutSetting}, so no entity matches`);
        }
        return this.found ? undefined : {withComponents, withoutComponents, includeDisabled};
    }

    private names(setting: string, presence: ListPresence): readonly string[] | undefined {
        if (presence === "optional" && !Object.hasOwn(this.values, setting)) return NO_NAMES;
        const value = this.values[setting];
        if (isNameList(value)) return value;
        this.problem(settingPath(setting), `names components as a list of names, got ${describeJson(value)}`);
        return undefined;
    }

    private flag(setting: string): boolean | undefined {
        if (!Object.hasOwn(this.values, setting)) return ENABLED_ONLY;
        const value = this.values[setting];
        if (typeof value === "boolean") return value;
        this.problem(settingPath(setting), `is true or false, got ${describeJson(value)}`);
        return undefined;
    }

    private owners(names: readonly string[], setting: string): BlueprintFieldOwner[] {
        return names.flatMap((name, index) => {
            if (names.indexOf(name) !== index) {
                this.problem(name, `${name} is listed twice in ${setting}`);
                return [];
            }
            const owner = this.owner(name);
            return owner === undefined ? [] : [owner];
        });
    }

    private owner(name: string): BlueprintFieldOwner | undefined {
        return componentTypeNamed(name, `${this.nodeType} filters entities by their components`, this.scope, (subject, message) => this.problem(subject, message))?.owner;
    }

    private problem(subject: string, message: string): void {
        this.found = true;
        this.report(subject, message);
    }
}

export function resolveEntityFilter(values: SceneJsonObject, nodeType: string, settings: EntityFilterSettings, scope: BlueprintScope, report: NameProblem): EntityFilter | undefined {
    return new EntityFilterResolver(values, nodeType, scope, report).resolve(settings);
}
