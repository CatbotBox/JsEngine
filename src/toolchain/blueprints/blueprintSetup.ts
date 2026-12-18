import type {BlueprintFunction, BlueprintNode, BlueprintParameter} from "../../engine/blueprints/blueprintDocument";
import {BLUEPRINT_ASSET_TYPES, isBlueprintAssetType} from "../../engine/blueprints/blueprintValues";
import type {BlueprintValueType} from "../../engine/blueprints/blueprintValues";
import {describeJson} from "../../engine/scene/sceneDocument";
import {INPUT_MAP_RESOURCE_NAME} from "../../engine/input/inputMap";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {closeMatchHint} from "../projectData/closeMatchHint";
import type {BlueprintCatalogField, BlueprintCatalogFunction} from "./blueprintCatalog";
import type {CustomEvent} from "./blueprintCustomEvents";
import {resolveEntityFilter} from "./blueprintEntityFilters";
import {InteropSetup, settingPath} from "./blueprintInteropSetup";
import {identifierFrom, upperFirst} from "./blueprintNames";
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
const ADDABLE_TYPES: readonly BlueprintValueType[] = ["number", "integer", "vec2", "vec3"];
const ADDING_USES: readonly FieldUse[] = ["add", "entityAdd"];
const OWN_ROW_WRITES: readonly FieldUse[] = ["write", "add"];
const HANDLED_TYPES = `number, integer, boolean, string, vec2, vec3 and entity fields, and ${BLUEPRINT_ASSET_TYPES.join(", ")} assets`;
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
    private readonly interop: InteropSetup;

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

    public constructor(private readonly node: BlueprintNode, private readonly scope: BlueprintScope, private readonly problems: BlueprintProblems, body: BlueprintBody) {
        this.interop = new InteropSetup(node, scope, body, (subject, message) => this.problem(subject, message));
    }

    public projectFunction(setting: string): BlueprintCatalogFunction | undefined {
        return remembered(this.projectFunctions, setting, this.interop.projectFunction(setting));
    }

    public graphFunction(setting: string): BlueprintFunction | undefined {
        return remembered(this.graphFunctions, setting, this.interop.graphFunction(setting));
    }

    public functionInputs(): readonly BlueprintParameter[] | undefined {
        return this.interop.functionParameters("inputs");
    }

    public functionOutputs(): readonly BlueprintParameter[] | undefined {
        return this.interop.functionParameters("outputs");
    }

    public customEvent(setting: string, parametersSetting: string): CustomEvent | undefined {
        return remembered(this.customEvents, setting, this.interop.customEvent(setting, parametersSetting));
    }

    public raisedEvent(setting: string): RaisedEvent | undefined {
        return remembered(this.raisedEvents, setting, this.interop.raisedEvent(setting));
    }

    public entityFilter(withSetting: string, withoutSetting: string, includeDisabledSetting: string): EntityFilter | undefined {
        const settings = {withSetting, withoutSetting, includeDisabledSetting};
        const filter = resolveEntityFilter(this.node.values, this.node.type, settings, this.scope, (subject, message) => this.problem(subject, message));
        return remembered(this.entityFilters, withSetting, filter);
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
        const name = this.node.values[setting];
        if (typeof name !== "string" || name.length === 0) {
            this.problem(settingPath(setting), `names one of the graph's variables, got ${describeJson(name)}`);
            return undefined;
        }
        const field = this.scope.variables.get(name);
        if (field === undefined) {
            this.problem(name, `no variable is named ${name}${closeMatchHint(name, this.scope.variables.keys())}`);
            return undefined;
        }
        return this.resolved(setting, name, this.scope.ownOwner, field, "read");
    }

    public component(setting: string): BlueprintFieldOwner | undefined {
        const type = this.componentType(setting);
        if (type === undefined) return undefined;
        this.components.set(setting, type.owner);
        return type.owner;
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
        const name = this.node.values[setting];
        if (typeof name !== "string" || name.length === 0) {
            this.problem(settingPath(setting), `names a component, got ${describeJson(name)}`);
            return undefined;
        }
        const type = this.scope.type(name);
        if (type === undefined) {
            this.problem(name, `no component is named ${name}${closeMatchHint(name, this.scope.componentNames())}`);
            return undefined;
        }
        if (type.owner.role !== "component") {
            this.problem(name, `${name} is a resource; ${this.node.type} works on components`);
            return undefined;
        }
        return type;
    }

    public action(setting: string): string | undefined {
        const name = this.node.values[setting];
        const actions = this.scope.catalog.inputActions;
        if (typeof name !== "string" || name.length === 0) {
            this.problem(settingPath(setting), `names an input action, got ${describeJson(name)}`);
            return undefined;
        }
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
        const path = this.node.values[setting];
        const scenes = this.scope.catalog.scenes;
        if (typeof path !== "string" || path.length === 0) {
            this.problem(settingPath(setting), `names a scene file, got ${describeJson(path)}`);
            return undefined;
        }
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
        if (use === "resource" && owner.role !== "resource") {
            this.problem(subject, `${owner.name} is a component; resource.get reads resources and field.get reads the owner's components`);
            return false;
        }
        if (use !== "resource" && owner.role === "resource") {
            this.problem(subject, `${owner.name} is a resource; read it with resource.get`);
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

    private problem(subject: string, message: string): void {
        this.problems.node(this.node.id, subject, message);
    }
}
