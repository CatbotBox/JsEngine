import type {BlueprintFunction, BlueprintNode, BlueprintParameter} from "../../engine/blueprints/blueprintDocument";
import {describeJson} from "../../engine/scene/sceneDocument";
import {closeMatchHint} from "../projectData/closeMatchHint";
import type {BlueprintCatalogFunction} from "./blueprintCatalog";
import {eventNameOf, eventParametersOf} from "./blueprintCustomEvents";
import type {CustomEvent, NameProblem} from "./blueprintCustomEvents";
import {raiseMethodName} from "./blueprintInteropNames";
import type {RaisedEvent} from "./blueprintNodeDefinition";
import type {BlueprintBody} from "./blueprintGraphBodies";
import type {BlueprintScope} from "./blueprintScope";

const EVENT_SEPARATOR = ".";
const CALLABLE_TYPES = "number, boolean, string, Entity and ReadonlyVec<2> or <3> values";
const NO_EVENTS: ReadonlyMap<string, CustomEvent> = new Map<string, CustomEvent>();

export function settingPath(setting: string): string {
    return `values.${setting}`;
}

export class InteropSetup {
    public constructor(private readonly node: BlueprintNode, private readonly scope: BlueprintScope, private readonly body: BlueprintBody, private readonly problem: NameProblem) {
    }

    public projectFunction(setting: string): BlueprintCatalogFunction | undefined {
        const key = this.node.values[setting];
        const functions = this.scope.catalog.functions;
        if (typeof key !== "string" || key.length === 0) {
            this.problem(settingPath(setting), `names an exported project function as "file#name", got ${describeJson(key)}`);
            return undefined;
        }
        const found = functions.get(key);
        if (found === undefined) this.problem(key, `${key} names no exported project function that takes and gives only ${CALLABLE_TYPES}${closeMatchHint(key, functions.keys())}`);
        return found;
    }

    public graphFunction(setting: string): BlueprintFunction | undefined {
        const name = this.node.values[setting];
        if (typeof name !== "string" || name.length === 0) {
            this.problem(settingPath(setting), `names one of the graph's functions, got ${describeJson(name)}`);
            return undefined;
        }
        const found = this.scope.functions.get(name);
        if (found === undefined) this.problem(name, `no graph function is named ${name}${closeMatchHint(name, this.scope.functions.keys())}`);
        return found;
    }

    public functionParameters(direction: "inputs" | "outputs"): readonly BlueprintParameter[] | undefined {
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
        return parameters === undefined ? undefined : {name, parameters};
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
        return event === undefined ? undefined : {owner: type.owner, event};
    }
}
