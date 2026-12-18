import type {BlueprintComponent, BlueprintParameter} from "../../engine/blueprints/blueprintDocument";
import {GENERATED_INDENT} from "../generate/generatedModule";
import {callQueueLines, FIRST_CALL_HINT, FIRST_CALL_VALUE, ONE_TICK_HINT, ONE_TICK_VALUE, queueKeepingLines, tickOf} from "./blueprintCallQueue";
import type {CallQueueNames} from "./blueprintCallQueue";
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
    private queueNames: CallQueueNames | undefined;
    private eventsClass: string | undefined;

    public constructor(private readonly module: BlueprintModule, private readonly events: ReadonlyMap<string, CustomEvent>, private readonly component: BlueprintComponent) {
    }

    public calls(event: CustomEvent, world: string): CustomEventCalls {
        let callType = this.callTypes.get(event.name);
        if (callType === undefined) this.callTypes.set(event.name, callType = this.module.names.claim(`${upperFirst(event.name)}${CALL_SUFFIX}`));
        this.queueNames ??= {
            queueClass: this.module.names.claim(QUEUE_CLASS_HINT),
            oneTick: this.module.constant(ONE_TICK_HINT, ONE_TICK_VALUE),
            firstCall: this.module.constant(FIRST_CALL_HINT, FIRST_CALL_VALUE),
        };
        this.eventsClass ??= this.module.names.claim(`${this.module.componentName}${EVENTS_SUFFIX}`);
        return {nameHint: `${event.name}${CALLS_SUFFIX}`, type: `readonly ${callType}[]`, initializer: `${world}.resources.getOrCreate(${this.eventsClass}).${event.name}.take(${tickOf(world)})`};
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
        const push = `${WORLD_PARAMETER}.resources.getOrCreate(${this.eventsClass}).${event.name}.push({${fields.join(LIST_SEPARATOR)}}, ${tickOf(WORLD_PARAMETER)});`;
        return [head, `${GENERATED_INDENT}${this.unhandledReturn()}`, `${GENERATED_INDENT}${push}`, "}"];
    }

    private unhandledReturn(): string {
        const entities = `${WORLD_PARAMETER}.entityManager`;
        const handled = [`${entities}.exists(${ENTITY_PARAMETER})`, `${entities}.hasComponent(${ENTITY_PARAMETER}, ${this.module.componentName})`];
        if (!this.component.includeDisabled) handled.push(`${entities}.isEnabled(${ENTITY_PARAMETER})`);
        handled.push(`${WORLD_PARAMETER}.tryGetSystem(${this.module.systemName})?.enabled`);
        return `if (${handled.map(check => `!${check}`).join(ANY_SEPARATOR)}) return;`;
    }

    public blocks(): (readonly string[])[] {
        if (this.queueNames === undefined || this.eventsClass === undefined) return [];
        const queued = this.queuedEvents();
        return [...queued.map(event => this.callTypeLines(event)), callQueueLines(this.queueNames), this.eventsLines(this.eventsClass, this.queueNames.queueClass, queued)];
    }

    public systemLines(): string[] {
        if (this.eventsClass === undefined) return [];
        return queueKeepingLines(this.eventsClass, this.queuedEvents().map(event => event.name));
    }

    private queuedEvents(): CustomEvent[] {
        return [...this.events.values()].filter(event => this.callTypes.has(event.name));
    }

    private callTypeLines(event: CustomEvent): string[] {
        const members = [`readonly ${ENTITY_PARAMETER}: ${this.module.type(ENTITY_TYPE)};`];
        for (const parameter of event.parameters) members.push(`readonly ${parameter.name}: ${this.module.valueTypeText(parameter.type)};`);
        return [`interface ${this.callTypes.get(event.name)} {`, ...members.map(member => `${GENERATED_INDENT}${member}`), "}"];
    }

    private eventsLines(eventsClass: string, queueClass: string, queued: readonly CustomEvent[]): string[] {
        const members = queued.map(event => `${GENERATED_INDENT}public readonly ${event.name} = new ${queueClass}<${this.callTypes.get(event.name)}>();`);
        return [`class ${eventsClass} extends ${this.module.value(RESOURCE_CLASS)} {`, ...members, "}"];
    }
}
