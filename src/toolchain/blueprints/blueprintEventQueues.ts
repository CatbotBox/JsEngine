import type {BlueprintComponent, BlueprintParameter} from "../../engine/blueprints/blueprintDocument";
import {GENERATED_INDENT} from "../generate/generatedModule";
import type {CustomEvent} from "./blueprintCustomEvents";
import {ENTITY_TYPE, RESOURCE_CLASS, VEC, WORLD_TYPE} from "./blueprintEngineNames";
import {ENTITY_PARAMETER, raiseMethodName, WORLD_PARAMETER} from "./blueprintInteropNames";
import type {BlueprintModule} from "./blueprintModule";
import {upperFirst} from "./blueprintNames";

export interface CustomEventCalls {
    readonly nameHint: string;
    readonly type: string;
    readonly initializer: string;
}

const CALL_SUFFIX = "Call";
const CALLS_SUFFIX = "Calls";
const EVENTS_SUFFIX = "Events";
const QUEUE_CLASS_HINT = "CallQueue";
const LIST_SEPARATOR = ", ";
const ANY_SEPARATOR = " || ";

function isVector(parameter: BlueprintParameter): boolean {
    return parameter.type === "vec2" || parameter.type === "vec3";
}

export class EventQueueLines {
    private readonly callTypes = new Map<string, string>();
    private queueClass: string | undefined;
    private eventsClass: string | undefined;

    public constructor(private readonly module: BlueprintModule, private readonly events: ReadonlyMap<string, CustomEvent>, private readonly component: BlueprintComponent) {
    }

    public calls(event: CustomEvent, world: string): CustomEventCalls {
        let callType = this.callTypes.get(event.name);
        if (callType === undefined) this.callTypes.set(event.name, callType = this.module.names.claim(`${upperFirst(event.name)}${CALL_SUFFIX}`));
        this.queueClass ??= this.module.names.claim(QUEUE_CLASS_HINT);
        this.eventsClass ??= this.module.names.claim(`${this.module.componentName}${EVENTS_SUFFIX}`);
        return {nameHint: `${event.name}${CALLS_SUFFIX}`, type: `readonly ${callType}[]`, initializer: `${world}.resources.getOrCreate(${this.eventsClass}).${event.name}.take()`};
    }

    public raiseLines(): string[] {
        return [...this.events.values()].flatMap(event => ["", ...this.raiseMethod(event)].map(line => line === "" ? line : `${GENERATED_INDENT}${line}`));
    }

    private raiseMethod(event: CustomEvent): string[] {
        const parameters = [`${WORLD_PARAMETER}: ${this.module.type(WORLD_TYPE)}`, `${ENTITY_PARAMETER}: ${this.module.type(ENTITY_TYPE)}`];
        for (const parameter of event.parameters) parameters.push(`${parameter.name}: ${this.module.valueTypeText(parameter.type)}`);
        const head = `public static ${raiseMethodName(event.name)}(${parameters.join(LIST_SEPARATOR)}): void {`;
        if (this.eventsClass === undefined || !this.callTypes.has(event.name)) return [`${head}}`];
        const fields = [ENTITY_PARAMETER, ...event.parameters.map(parameter => isVector(parameter) ? `${parameter.name}: ${this.module.value(VEC)}.clone(${parameter.name})` : parameter.name)];
        return [head, `${GENERATED_INDENT}${this.unownedReturn()}`, `${GENERATED_INDENT}${WORLD_PARAMETER}.resources.getOrCreate(${this.eventsClass}).${event.name}.push({${fields.join(LIST_SEPARATOR)}});`, "}"];
    }

    private unownedReturn(): string {
        const entities = `${WORLD_PARAMETER}.entityManager`;
        const owned = [`${entities}.exists(${ENTITY_PARAMETER})`, `${entities}.hasComponent(${ENTITY_PARAMETER}, ${this.module.componentName})`];
        if (!this.component.includeDisabled) owned.push(`${entities}.isEnabled(${ENTITY_PARAMETER})`);
        return `if (${owned.map(check => `!${check}`).join(ANY_SEPARATOR)}) return;`;
    }

    public blocks(): (readonly string[])[] {
        if (this.queueClass === undefined || this.eventsClass === undefined) return [];
        const queued = [...this.events.values()].filter(event => this.callTypes.has(event.name));
        return [...queued.map(event => this.callTypeLines(event)), this.queueLines(this.queueClass), this.eventsLines(this.eventsClass, queued)];
    }

    private callTypeLines(event: CustomEvent): string[] {
        const members = [`readonly ${ENTITY_PARAMETER}: ${this.module.type(ENTITY_TYPE)};`];
        for (const parameter of event.parameters) members.push(`readonly ${parameter.name}: ${this.module.valueTypeText(parameter.type)};`);
        return [`interface ${this.callTypes.get(event.name)} {`, ...members.map(member => `${GENERATED_INDENT}${member}`), "}"];
    }

    private queueLines(queueClass: string): string[] {
        const indent = GENERATED_INDENT, body = `${GENERATED_INDENT}${GENERATED_INDENT}`;
        return [
            `class ${queueClass}<Call> {`,
            `${indent}private queued: Call[] = [];`,
            `${indent}private taken: Call[] = [];`,
            "",
            `${indent}public push(call: Call): void {`,
            `${body}this.queued.push(call);`,
            `${indent}}`,
            "",
            `${indent}public take(): readonly Call[] {`,
            `${body}const calls = this.queued;`,
            `${body}this.queued = this.taken;`,
            `${body}this.queued.length = 0;`,
            `${body}this.taken = calls;`,
            `${body}return calls;`,
            `${indent}}`,
            "}",
        ];
    }

    private eventsLines(eventsClass: string, queued: readonly CustomEvent[]): string[] {
        const members = queued.map(event => `${GENERATED_INDENT}public readonly ${event.name} = new ${this.queueClass}<${this.callTypes.get(event.name)}>();`);
        return [`class ${eventsClass} extends ${this.module.value(RESOURCE_CLASS)} {`, ...members, "}"];
    }
}
