import {DEFAULT_COMPONENT_CATEGORY} from "../scene/fieldSchema";
import {isSceneJsonObject} from "../scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../scene/sceneDocument";
import {BLUEPRINT_PIN_SEPARATOR, blueprintRolesList, DEFAULT_BLUEPRINT_ROLES, isBlueprintRoles} from "./blueprintDocument";
import type {
    BlueprintComponent,
    BlueprintDocument,
    BlueprintFunction,
    BlueprintLink,
    BlueprintNode,
    BlueprintNodePosition,
    BlueprintParameter,
    BlueprintRoles,
    BlueprintSettings,
    BlueprintVariable,
} from "./blueprintDocument";
import {BLUEPRINT_VALUE_TYPES, blueprintValueExpectation, defaultBlueprintValue, isBlueprintValue, isBlueprintValueType} from "./blueprintValues";
import type {BlueprintValue, BlueprintValueType} from "./blueprintValues";

export type BlueprintErrorOf = (key: string, expectation: string, actual: unknown) => Error;

const NO_NAMES: readonly string[] = [];
const ORIGIN: BlueprintNodePosition = [0, 0];
const POSITION_LENGTH = 2;
const LINK_LENGTH = 2;
const PIN_REFERENCE_PARTS = 2;
const NODE_ID_EXPECTATION = "a node id no other node uses";

type Decode<T> = (value: unknown, keyPath: string) => T;

interface ListItem {
    readonly json: SceneJsonObject;
    readonly keyPath: string;
}

interface NodeIdPlace {
    readonly id: string;
    readonly keyPath: string;
}

function keyPathOf(parent: string, key: string): string {
    return parent === "" ? key : `${parent}.${key}`;
}

function isPinReference(end: unknown): end is string {
    if (typeof end !== "string") return false;
    const parts = end.split(BLUEPRINT_PIN_SEPARATOR);
    return parts.length === PIN_REFERENCE_PARTS && parts.every(part => part.length > 0);
}

class BlueprintDecoder {
    public constructor(private readonly errorOf: BlueprintErrorOf) {
    }

    public document(json: SceneJsonObject): BlueprintDocument {
        const component = this.component(this.object(json.component, "component"), "component");
        const variables = this.optional(json, "", "variables", [], (value, keyPath) => this.list(value, keyPath, item => this.variable(item)));
        this.requireUnique(variables.map(variable => variable.name), "variables", "name", "a variable name no other variable uses");
        const settings = this.optional(json, "", "settings", this.settings({json: {}, keyPath: "settings"}), (value, keyPath) => this.settings({json: this.object(value, keyPath), keyPath}));
        const nodes = this.nodes(json, "");
        const links = this.optional(json, "", "links", [], (value, keyPath) => this.links(value, keyPath));
        const functions = this.optional(json, "", "functions", [], (value, keyPath) => this.list(value, keyPath, item => this.graphFunction(item)));
        this.requireUnique(functions.map(each => each.name), "functions", "name", "a function name no other function uses");
        this.requireUniqueNodeIds([
            ...nodes.map((node, index) => ({id: node.id, keyPath: `nodes[${index}].id`})),
            ...functions.flatMap((each, at) => each.nodes.map((node, index) => ({id: node.id, keyPath: `functions[${at}].nodes[${index}].id`}))),
        ]);
        return {component, variables, settings, nodes, links, functions};
    }

    private nodes(json: SceneJsonObject, parent: string): BlueprintNode[] {
        return this.optional(json, parent, "nodes", [], (value, keyPath) => this.list(value, keyPath, item => this.node(item)));
    }

    private graphFunction({json, keyPath}: ListItem): BlueprintFunction {
        const inputs = this.parameters(json, keyPath, "inputs", "an input name no other input uses");
        const outputs = this.parameters(json, keyPath, "outputs", "an output name no other output uses");
        return {
            name: this.nonEmptyString(json.name, keyPathOf(keyPath, "name")),
            exported: this.optional(json, keyPath, "exported", false, (value, path) => this.boolean(value, path)),
            inputs,
            outputs,
            nodes: this.nodes(json, keyPath),
            links: this.optional(json, keyPath, "links", [], (value, path) => this.links(value, path)),
        };
    }

    private parameters(json: SceneJsonObject, parent: string, key: string, expectation: string): BlueprintParameter[] {
        const parameters = this.optional(json, parent, key, [], (value, keyPath) => this.list(value, keyPath, item => this.parameter(item)));
        this.requireUnique(parameters.map(parameter => parameter.name), keyPathOf(parent, key), "name", expectation);
        return parameters;
    }

    private parameter({json, keyPath}: ListItem): BlueprintParameter {
        return {name: this.nonEmptyString(json.name, keyPathOf(keyPath, "name")), type: this.valueType(json.type, keyPathOf(keyPath, "type"))};
    }

    private requireUniqueNodeIds(places: readonly NodeIdPlace[]): void {
        const seen = new Set<string>();
        for (const place of places) {
            if (seen.has(place.id)) throw this.errorOf(place.keyPath, NODE_ID_EXPECTATION, place.id);
            seen.add(place.id);
        }
    }

    private component(json: SceneJsonObject, keyPath: string): BlueprintComponent {
        return {
            name: this.nonEmptyString(json.name, keyPathOf(keyPath, "name")),
            category: this.optional(json, keyPath, "category", DEFAULT_COMPONENT_CATEGORY, (value, path) => this.nonEmptyString(value, path)),
            requires: this.optional(json, keyPath, "requires", NO_NAMES, (value, path) => this.names(value, path)),
            includeDisabled: this.optional(json, keyPath, "includeDisabled", false, (value, path) => this.boolean(value, path)),
        };
    }

    private variable({json, keyPath}: ListItem): BlueprintVariable {
        const name = this.nonEmptyString(json.name, keyPathOf(keyPath, "name"));
        const type = this.valueType(json.type, keyPathOf(keyPath, "type"));
        return {name, type, default: this.optional(json, keyPath, "default", defaultBlueprintValue(type), (value, path) => this.value(type, value, path))};
    }

    private settings({json, keyPath}: ListItem): BlueprintSettings {
        return {
            after: this.optional(json, keyPath, "after", NO_NAMES, (value, path) => this.names(value, path)),
            before: this.optional(json, keyPath, "before", NO_NAMES, (value, path) => this.names(value, path)),
            roles: this.optional(json, keyPath, "roles", DEFAULT_BLUEPRINT_ROLES, (value, path) => this.roles(value, path)),
            predicted: this.optional(json, keyPath, "predicted", false, (value, path) => this.boolean(value, path)),
        };
    }

    private node({json, keyPath}: ListItem): BlueprintNode {
        const idPath = keyPathOf(keyPath, "id");
        const id = this.nonEmptyString(json.id, idPath);
        if (id.includes(BLUEPRINT_PIN_SEPARATOR)) throw this.errorOf(idPath, `a node id without "${BLUEPRINT_PIN_SEPARATOR}"`, id);
        return {
            id,
            type: this.nonEmptyString(json.type, keyPathOf(keyPath, "type")),
            at: this.optional(json, keyPath, "at", ORIGIN, (value, path) => this.position(value, path)),
            values: this.optional(json, keyPath, "values", {}, (value, path) => this.object(value, path)),
        };
    }

    private position(value: unknown, keyPath: string): BlueprintNodePosition {
        const isPosition = Array.isArray(value) && value.length === POSITION_LENGTH && value.every(each => typeof each === "number" && Number.isFinite(each));
        if (!isPosition) throw this.errorOf(keyPath, "[x, y] as finite numbers", value);
        return [value[0], value[1]];
    }

    private links(value: unknown, keyPath: string): BlueprintLink[] {
        return this.array(value, keyPath, "a list of links").map((link, index) => {
            const isLink = Array.isArray(link) && link.length === LINK_LENGTH && isPinReference(link[0]) && isPinReference(link[1]);
            if (!isLink) throw this.errorOf(`${keyPath}[${index}]`, `["from.pin", "to.pin"], each naming a node id and one of its pins`, link);
            return [link[0] as string, link[1] as string];
        });
    }

    private requireUnique(values: readonly string[], listPath: string, key: string, expectation: string): void {
        const duplicate = values.findIndex((value, index) => values.indexOf(value) !== index);
        if (duplicate >= 0) throw this.errorOf(`${listPath}[${duplicate}].${key}`, expectation, values[duplicate]);
    }

    private list<T>(value: unknown, keyPath: string, decode: (item: ListItem) => T): T[] {
        return this.array(value, keyPath, "a list of objects").map((item, index) => {
            const itemPath = `${keyPath}[${index}]`;
            return decode({json: this.object(item, itemPath), keyPath: itemPath});
        });
    }

    private names(value: unknown, keyPath: string): string[] {
        return this.array(value, keyPath, "a list of names").map((name, index) => this.nonEmptyString(name, `${keyPath}[${index}]`));
    }

    private optional<T>(json: SceneJsonObject, parent: string, key: string, fallback: T, decode: Decode<T>): T {
        return Object.hasOwn(json, key) ? decode(json[key], keyPathOf(parent, key)) : fallback;
    }

    private valueType(value: unknown, keyPath: string): BlueprintValueType {
        if (!isBlueprintValueType(value)) throw this.errorOf(keyPath, `one of ${BLUEPRINT_VALUE_TYPES.join(", ")}`, value);
        return value;
    }

    private value(type: BlueprintValueType, value: unknown, keyPath: string): BlueprintValue {
        if (!isBlueprintValue(type, value)) throw this.errorOf(keyPath, blueprintValueExpectation(type), value);
        return value;
    }

    private roles(value: unknown, keyPath: string): BlueprintRoles {
        if (!isBlueprintRoles(value)) throw this.errorOf(keyPath, `one of ${blueprintRolesList()}`, value);
        return value;
    }

    private object(value: unknown, keyPath: string): SceneJsonObject {
        if (!isSceneJsonObject(value)) throw this.errorOf(keyPath, "an object", value);
        return value;
    }

    private array(value: unknown, keyPath: string, expectation: string): SceneJsonValue[] {
        if (!Array.isArray(value)) throw this.errorOf(keyPath, expectation, value);
        return value;
    }

    private nonEmptyString(value: unknown, keyPath: string): string {
        if (typeof value !== "string" || value.length === 0) throw this.errorOf(keyPath, "a non-empty string", value);
        return value;
    }

    private boolean(value: unknown, keyPath: string): boolean {
        if (typeof value !== "boolean") throw this.errorOf(keyPath, "true or false", value);
        return value;
    }
}

export function decodeBlueprintJson(json: SceneJsonObject, errorOf: BlueprintErrorOf): BlueprintDocument {
    return new BlueprintDecoder(errorOf).document(json);
}
