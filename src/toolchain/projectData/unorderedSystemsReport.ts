import type {World} from "../../engine/core";
import type {QueryAccessRecorder} from "../../engine/core/systemIntrospection";
import {systemsNotSeenRunning, unorderedSystems} from "../../engine/core/unorderedSystems";
import {textNode} from "./textTree";
import type {TextNode} from "./textTree";

type Use = "reads" | "writes";

export interface SharedComponentEntry {
    readonly component: string;
    readonly first: Use;
    readonly second: Use;
}

export interface UnorderedSystemsEntry {
    readonly group: string;
    readonly first: string;
    readonly second: string;
    readonly shared: readonly SharedComponentEntry[];
}

export interface UnorderedSystemsReport {
    readonly ticks: number;
    readonly unordered: readonly UnorderedSystemsEntry[];
    readonly notSeenRunning: readonly string[];
    readonly notChecked: readonly string[];
}

const NOT_CHECKED: readonly string[] = [
    "components a system reaches through getComponent or a ComponentLookup",
    "resources",
];
const NOTHING_UNORDERED = "every two systems seen sharing component data have a stated order";

function useOf(writes: boolean): Use {
    return writes ? "writes" : "reads";
}

export function unorderedSystemsReport(world: World, recorder: QueryAccessRecorder, ticks: number): UnorderedSystemsReport {
    return {
        ticks,
        unordered: unorderedSystems(world, recorder).map(({group, first, second, shared}) => ({
            group: group.constructor.name,
            first: first.constructor.name,
            second: second.constructor.name,
            shared: shared.map(({type, firstWrites, secondWrites}) => ({component: type.ctor.name, first: useOf(firstWrites), second: useOf(secondWrites)})),
        })),
        notSeenRunning: systemsNotSeenRunning(world, recorder).map(system => system.constructor.name).sort(),
        notChecked: NOT_CHECKED,
    };
}

function pairNode({first, second, shared}: UnorderedSystemsEntry): TextNode {
    return textNode(`${first} runs before ${second}`, shared.map(entry => textNode(`${entry.component}: the first ${entry.first}, the second ${entry.second}`)));
}

export function unorderedSystemsNodes({ticks, unordered, notSeenRunning, notChecked}: UnorderedSystemsReport): TextNode[] {
    const groups = [...new Set(unordered.map(entry => entry.group))];
    const notRun = notSeenRunning.length === 0 ? [] : [textNode(`systems that did nothing with their queries in ${ticks} ticks`, notSeenRunning.map(name => textNode(name)))];
    return [
        ...(groups.length === 0 ? [textNode(NOTHING_UNORDERED)] : groups.map(group => textNode(group, unordered.filter(entry => entry.group === group).map(pairNode)))),
        textNode("not checked", [...notChecked.map(text => textNode(text)), ...notRun]),
    ];
}
