import type {BlueprintFunction, BlueprintNode, BlueprintParameter} from "../../engine/blueprints/blueprintDocument";
import {BLUEPRINT_ASSET_TYPES, isBlueprintAssetType} from "../../engine/blueprints/blueprintValues";
import type {BlueprintValueType} from "../../engine/blueprints/blueprintValues";
import {describeJson} from "../../engine/scene/sceneDocument";
import {INPUT_MAP_RESOURCE_NAME} from "../../engine/input/inputMap";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {closeMatchHint} from "../projectData/closeMatchHint";
import type {BlueprintCatalogField, BlueprintCatalogFunction} from "./blueprintCatalog";
import {eventNameOf, eventParametersOf} from "./blueprintCustomEvents";
import type {CustomEvent, NameProblem} from "./blueprintCustomEvents";
import {componentTypeNamed, resolveEntityFilter} from "./blueprintEntityFilters";
import {raiseMethodName} from "./blueprintInteropNames";
import {identifierFrom, settingPath, upperFirst} from "./blueprintNames";
import type {
    BlueprintFieldOwner,
    BlueprintFieldReference,
    ComponentDefault,
    CountRange,
    CreatedComponent,
    EntityFilter,
    FieldUse,
    NodeSettings,
    NodeSetup,
    RaisedEvent,
} from "./blueprintNodeDefinition";
import type {BlueprintProblems} from "./blueprintProblems";
import type {BlueprintBody} from "./blueprintGraphBodies";
import type {BlueprintScope, ScopeType} from "./blueprintScope";

const FIELD_SEPARATOR = ".";
const EVENT_SEPARATOR = ".";
const CALLABLE_TYPES = "number, boolean, string, Entity and ReadonlyVec<2> or <3> values";
const ADDABLE_TYPES: readonly BlueprintValueType[] = ["number", "integer", "vec2", "vec3"];
const ADDING_USES: readonly FieldUse[] = ["add", "entityAdd", "resourceAdd"];
const RESOURCE_USES: readonly FieldUse[] = ["resource", "resourceWrite", "resourceAdd"];
const READING_USES: readonly FieldUse[] = ["read", "entityRead", "resource"];
const OWN_ROW_WRITES: readonly FieldUse[] = ["write", "add"];
const HANDLED_TYPES = `number, integer, boolean, string, vec2, vec3 and entity fields, and ${BLUEPRINT_ASSET_TYPES.join(", ")} assets`;
const NO_EVENTS: ReadonlyMap<string, CustomEvent> = new Map<string, CustomEvent>();
const NO_FIELDS: ReadonlyMap<string, BlueprintCatalogField> = new Map<string, BlueprintCatalogField>();

function missingSetting(kind: string, setting: string): never {
    throw new Error(`the ${kind} setting ${settingPath(setting)} was not resolved before emit`);
}

function remembered<T>(known: Map<string, T>, setting: string, resolved: T | undefined): T | undefined {
    if (resolved !== undefined) known.set(setting, resolved);
    return resolved;
}

export class NodeSettingsResolver implements NodeSetup {
    private readonly fields = new Map<string, BlueprintFieldReference>();
    private readonly components = new Map<string, BlueprintFieldOwner>();
    private readonly createdComponents = new Map<string, CreatedComponent>();
    private readonly actions = new Map<string, string>();
    private readonly scenes = new Map<string, string>();
    private readonly counts = new Map<string, number>();
    private readonly projectFunctions = new Map<string, BlueprintCatalogFunction>();
    private readonly graphFunctions = new Map<string, BlueprintFunction>();
    private readonly customEvents = new Map<string, CustomEvent>();
    private readonly raisedEvents = new Map<string, RaisedEvent>();
    private readonly entityFilters = new Map<string, EntityFilter>();
    private readonly problem: NameProblem = (subject, message) => this.problems.node(this.node.id, subject, message);

    public readonly settings: NodeSettings = {
        field: setting => this.fields.get(setting) ?? missingSetting("field", setting),
        variable: setting => this.fields.get(setting) ?? missingSetting("variable", setting),
        component: setting => this.components.get(setting) ?? missingSetting("component", setting),
        createdComponent: setting => this.createdComponents.get(setting) ?? missingSetting("component", setting),
        action: setting => this.actions.get(setting) ?? missingSetting("action", setting),
        scene: setting => this.scenes.get(setting) ?? missingSetting("scene", setting),
        count: setting => this.counts.get(setting) ?? missingSetting("count", setting),
        projectFunction: setting => this.projectFunctions.get(setting) ?? missingSetting("function", setting),
        graphFunction: setting => this.graphFunctions.get(setting) ?? missingSetting("function", setting),
        customEvent: setting => this.customEvents.get(setting) ?? missingSetting("event", setting),
        raisedEvent: setting => this.raisedEvents.get(setting) ?? missingSetting("event", setting),
        entityFilter: withSetting => this.entityFilters.get(withSetting) ?? missingSetting("entity filter", withSetting),
    };

    public constructor(private readonly node: BlueprintNode, private readonly scope: BlueprintScope, private readonly problems: BlueprintProblems, private readonly body: BlueprintBody) {
    }

    public projectFunction(setting: string): BlueprintCatalogFunction | undefined {
        const key = this.nameIn(setting, "an exported project function as \"file#name\"");
        if (key === undefined) return undefined;
        const functions = this.scope.catalog.functions, found = functions.get(key);
        if (found === undefined) this.problem(key, `${key} names no exported project function that takes and gives only ${CALLABLE_TYPES}${closeMatchHint(key, functions.keys())}`);
        return remembered(this.projectFunctions, setting, found);
    }

    public graphFunction(setting: string): BlueprintFunction | undefined {
        const name = this.nameIn(setting, "one of the graph's functions");
        if (name === undefined) return undefined;
        const functions = this.scope.functions, found = functions.get(name);
        if (found === undefined) this.problem(name, `no graph function is named ${name}${closeMatchHint(name, functions.keys())}`);
        return remembered(this.graphFunctions, setting, found);
    }

    public functionInputs(): readonly BlueprintParameter[] | undefined {
        return this.functionParameters("inputs");
    }

    public functionOutputs(): readonly BlueprintParameter[] | undefined {
        return this.functionParameters("outputs");
    }

    private functionParameters(direction: "inputs" | "outputs"): readonly BlueprintParameter[] | undefined {
        if (this.body.kind === "function") return this.body.graphFunction[direction];
        this.problem(this.node.type, `${this.node.type} belongs in one of the graph's functions`);
        return undefined;
    }

    public customEvent(setting: string, parametersSetting: string): CustomEvent | undefined {
        const name = eventNameOf(this.node.values[setting], settingPath(setting), this.problem);
        if (name === undefined) return undefined;
        const declarer = this.scope.customEventDeclarers.get(raiseMethodName(name));
        if (declarer !== this.node.id) {
            this.problem(name, `${declarer} already declares an event raised by ${raiseMethodName(name)}; give this one another name`);
            return undefined;
        }
        const parameters = eventParametersOf(this.node.values[parametersSetting], settingPath(parametersSetting), this.scope.moduleNames, this.problem);
        return remembered(this.customEvents, setting, parameters && {name, parameters});
    }

    public raisedEvent(setting: string): RaisedEvent | undefined {
        const text = this.node.values[setting];
        const [componentName = "", ...rest] = typeof text === "string" ? text.split(EVENT_SEPARATOR) : [];
        const eventName = rest.join(EVENT_SEPARATOR);
        if (typeof text !== "string" || componentName === "" || eventName === "") {
            this.problem(settingPath(setting), `names a custom event as "Component.event", got ${describeJson(text)}`);
            return undefined;
        }
        const type = this.scope.type(componentName);
        if (type === undefined || type.owner.role !== "component") {
            this.problem(text, `no component is named ${componentName}${closeMatchHint(componentName, this.scope.componentNames())}`);
            return undefined;
        }
        const events = type.kind === "own" ? this.scope.customEvents : type.type.events ?? NO_EVENTS;
        const event = events.get(eventName);
        if (event === undefined) this.problem(text, `${componentName} has no custom event ${eventName}${closeMatchHint(eventName, events.keys())}`);
        return remembered(this.raisedEvents, setting, event && {owner: type.owner, event});
    }

    public entityFilter(withSetting: string, withoutSetting: string, includeDisabledSetting: string): EntityFilter | undefined {
        const settings = {withSetting, withoutSetting, includeDisabledSetting};
        return remembered(this.entityFilters, withSetting, resolveEntityFilter(this.node.values, this.node.type, settings, this.scope, this.problem));
    }

    public field(setting: string, use: FieldUse): BlueprintFieldReference | undefined {
        const text = this.node.values[setting];
        const [typeName, ...keyParts] = typeof text === "string" ? text.split(FIELD_SEPARATOR) : [];
        const key = keyParts.join(FIELD_SEPARATOR);
        if (typeof text !== "string" || typeName === "" || key === "") {
            this.problem(settingPath(setting), `names a field as "Type.key", got ${describeJson(text)}`);
            return undefined;
        }
        const type = this.scope.type(typeName);
        if (type === undefined) {
            this.problem(text, `no component or resource is named ${typeName}${closeMatchHint(typeName, this.scope.typeNames())}`);
            return undefined;
        }
        const fields = type.kind === "own" ? type.fields : type.type.fields;
        if (!this.ownerFits(text, type.owner, use)) return undefined;
        if (fields === undefined) {
            this.problem(text, `${typeName} declares its own schema, so blueprints cannot see its fields yet`);
            return undefined;
        }
        const field = fields.get(key);
        if (field === undefined) {
            this.problem(text, `${typeName} has no field ${key}${closeMatchHint(key, fields.keys())}`);
            return undefined;
        }
        return this.resolved(setting, text, type.owner, field, use);
    }

    public variable(setting: string): BlueprintFieldReference | undefined {
        const name = this.nameIn(setting, "one of the graph's variables");
        if (name === undefined) return undefined;
        const field = this.scope.variables.get(name);
        if (field === undefined) {
            this.problem(name, `no variable is named ${name}${closeMatchHint(name, this.scope.variables.keys())}`);
            return undefined;
        }
        return this.resolved(setting, name, this.scope.ownOwner, field, "read");
    }

    public component(setting: string): BlueprintFieldOwner | undefined {
        return remembered(this.components, setting, this.componentType(setting)?.owner);
    }

    public createdComponent(setting: string): CreatedComponent | undefined {
        const type = this.componentType(setting);
        if (type === undefined) return undefined;
        const {owner} = type;
        if (type.kind === "catalog" && type.type.needsConstructorArguments === true) {
            this.problem(owner.name, `${owner.name} needs constructor arguments, so ${this.node.type} cannot create it`);
            return undefined;
        }
        const defaults: ComponentDefault[] = [];
        for (const field of (type.kind === "own" ? type.fields : type.type.fields ?? NO_FIELDS).values()) {
            if (field.defaultPath === undefined) continue;
            if (field.type === undefined || !isBlueprintAssetType(field.type)) {
                this.problem(owner.name, `${owner.name}.${field.key} defaults to a ${field.kind}, which blueprints cannot hold, so ${this.node.type} cannot give it its default`);
                return undefined;
            }
            const source = this.scope.declareOwnAssetField(identifierFrom(`${this.node.id}${upperFirst(field.key)}`), field.type, field.defaultPath);
            defaults.push({key: field.key, source});
        }
        const created: CreatedComponent = {owner, defaults};
        this.createdComponents.set(setting, created);
        return created;
    }

    private componentType(setting: string): ScopeType | undefined {
        const name = this.nameIn(setting, "a component");
        return name === undefined ? undefined : componentTypeNamed(name, `${this.node.type} works on components`, this.scope, this.problem);
    }

    public action(setting: string): string | undefined {
        const name = this.nameIn(setting, "an input action");
        if (name === undefined) return undefined;
        const actions = this.scope.catalog.inputActions;
        if (actions.size === 0) {
            this.problem(name, `the project has no input actions; bind an ${INPUT_MAP_RESOURCE_NAME} asset under "resources" in ${PROJECT_MANIFEST_FILE} and name the action there`);
            return undefined;
        }
        if (!actions.has(name)) {
            this.problem(name, `no input action is named ${name}${closeMatchHint(name, actions)}`);
            return undefined;
        }
        this.actions.set(setting, name);
        return name;
    }

    public scene(setting: string): string | undefined {
        const path = this.nameIn(setting, "a scene file");
        if (path === undefined) return undefined;
        const scenes = this.scope.catalog.scenes;
        if (!scenes.has(path)) {
            this.problem(settingPath(setting), `no scene file is named ${path}${closeMatchHint(path, scenes)}`);
            return undefined;
        }
        this.scenes.set(setting, path);
        return path;
    }

    public count(setting: string, range: CountRange): number | undefined {
        const value = Object.hasOwn(this.node.values, setting) ? this.node.values[setting] : range.fallback;
        if (typeof value !== "number" || !Number.isSafeInteger(value) || value < range.min || value > range.max) {
            this.problem(settingPath(setting), `must be a whole number from ${range.min} to ${range.max}, got ${describeJson(value)}`);
            return undefined;
        }
        this.counts.set(setting, value);
        return value;
    }

    private ownerFits(subject: string, owner: BlueprintFieldOwner, use: FieldUse): boolean {
        const usesResource = RESOURCE_USES.includes(use), reads = READING_USES.includes(use);
        if (usesResource && owner.role !== "resource") {
            const works = reads ? "resource.get reads resources and field.get reads the owner's components" : `${this.node.type} changes resources, and field.set and field.add change the owner's components`;
            this.problem(subject, `${owner.name} is a component; ${works}`);
            return false;
        }
        if (!usesResource && owner.role === "resource") {
            this.problem(subject, `${owner.name} is a resource; ${reads ? "read it with resource.get" : "change it with resource.set or resource.add"}`);
            return false;
        }
        if (OWN_ROW_WRITES.includes(use) && !owner.present) {
            this.problem(subject, `${owner.name} is not one of the graph's required components, so an owner may lack it; require it to set its fields`);
            return false;
        }
        return true;
    }

    private resolved(setting: string, subject: string, owner: BlueprintFieldOwner, field: BlueprintCatalogField, use: FieldUse): BlueprintFieldReference | undefined {
        if (field.type === undefined) {
            this.problem(subject, `${owner.name}.${field.key} is a ${field.kind} field; blueprints handle ${HANDLED_TYPES} fields`);
            return undefined;
        }
        if (ADDING_USES.includes(use) && !ADDABLE_TYPES.includes(field.type)) {
            this.problem(subject, `${this.node.type} adds to ${ADDABLE_TYPES.join(", ")} fields, and ${owner.name}.${field.key} is ${field.type}`);
            return undefined;
        }
        const reference: BlueprintFieldReference = {owner, key: field.key, type: field.type};
        this.fields.set(setting, reference);
        return reference;
    }

    private nameIn(setting: string, what: string): string | undefined {
        const name = this.node.values[setting];
        if (typeof name === "string" && name.length > 0) return name;
        this.problem(settingPath(setting), `names ${what}, got ${describeJson(name)}`);
        return undefined;
    }
}
