import {GENERATED_INDENT} from "../generate/generatedModule";

export interface CallQueueNames {
    readonly queueClass: string;
    readonly oneTick: string;
    readonly firstCall: string;
}

export const ONE_TICK_HINT = "ONE_TICK";
export const ONE_TICK_VALUE = "1";
export const FIRST_CALL_HINT = "FIRST_CALL";
export const FIRST_CALL_VALUE = "0";
const EVENTS_LOCAL = "events";
const THIS_WORLD = "this.world";

export function tickOf(world: string): string {
    return `${world}.time.tickCount`;
}

export function queueKeepingLines(eventsClass: string, events: readonly string[]): string[] {
    const restamps = events.map(event => `${GENERATED_INDENT}${EVENTS_LOCAL}.${event}.restamp(${tickOf(THIS_WORLD)});`);
    return [
        "override onEnable(): void {",
        `${GENERATED_INDENT}const ${EVENTS_LOCAL} = ${THIS_WORLD}.resources.tryGet(${eventsClass});`,
        `${GENERATED_INDENT}if (${EVENTS_LOCAL} === undefined) return;`,
        ...restamps,
        "}",
        "",
        "protected override onDestroy(): void {",
        `${GENERATED_INDENT}${THIS_WORLD}.resources.remove(${eventsClass});`,
        "}",
    ];
}

export function callQueueLines({queueClass, oneTick, firstCall}: CallQueueNames): string[] {
    const indent = GENERATED_INDENT, body = `${GENERATED_INDENT}${GENERATED_INDENT}`;
    return [
        `class ${queueClass}<Call> {`,
        `${indent}private queued: Call[] = [];`,
        `${indent}private taken: Call[] = [];`,
        `${indent}private readonly ticks: number[] = [];`,
        "",
        `${indent}public push(call: Call, tick: number): void {`,
        `${body}this.dropRaisedBefore(tick - ${oneTick});`,
        `${body}this.queued.push(call);`,
        `${body}this.ticks.push(tick);`,
        `${indent}}`,
        "",
        `${indent}public take(tick: number): readonly Call[] {`,
        `${body}this.dropRaisedBefore(tick - ${oneTick});`,
        `${body}const calls = this.queued;`,
        `${body}this.queued = this.taken;`,
        `${body}this.queued.length = 0;`,
        `${body}this.ticks.length = 0;`,
        `${body}this.taken = calls;`,
        `${body}return calls;`,
        `${indent}}`,
        "",
        `${indent}public restamp(tick: number): void {`,
        `${body}this.ticks.fill(tick);`,
        `${indent}}`,
        "",
        `${indent}private dropRaisedBefore(tick: number): void {`,
        `${body}let stale = ${firstCall};`,
        `${body}while (stale < this.ticks.length && this.ticks[stale] < tick) stale++;`,
        `${body}if (stale === ${firstCall}) return;`,
        `${body}this.queued.splice(${firstCall}, stale);`,
        `${body}this.ticks.splice(${firstCall}, stale);`,
        `${indent}}`,
        "}",
    ];
}
