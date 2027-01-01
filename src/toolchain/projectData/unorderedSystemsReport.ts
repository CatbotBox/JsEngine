import type {World} from "../../engine/core";
import type {QueryAccessRecorder} from "../../engine/core/systemIntrospection";
import {systemsNotSeenRunning, systemsWithUndeclaredResources, unorderedSystems} from "../../engine/core/unorderedSystems";
import {textNode} from "./textTree";
import type {TextNode} from "./textTree";

type Use = "reads" | "writes";

export interface SharedComponentEntry {
    readonly component: string;
    readonly first: Use;
    readonly second: Use;
}

export interface SharedResourceEntry {
    readonly resource: string;
    readonly first: Use;
    readonly second: Use;
}

export interface UnorderedSystemsEntry {
    readonly group: string;
    readonly first: string;
    readonly second: string;
    readonly shared: readonly SharedComponentEntry[];
    readonly sharedResources: readonly SharedResourceEntry[];
}

export interface UnorderedSystemsReport {
    readonly ticks: number;
    readonly unordered: readonly UnorderedSystemsEntry[];
    readonly notSeenRunning: readonly string[];
    readonly notChecked: readonly string[];
    readonly resourcesNotDeclared: readonly string[];
}

const NOT_CHECKED: readonly string[] = [
    "components a system reaches through getComponent or a ComponentLookup",
    "resources that a system does not declare",
];
const UNDECLARED_RESOURCES = "systems that don't declare all the resources they use";
const NOTHING_UNORDERED = "every two systems seen sharing component data or declared resources have a stated order";

function useOf(writes: boolean): Use {
    return writes ? "writes" : "reads";
}

export function unorderedSystemsReport(world: World, recorder: QueryAccessRecorder, ticks: number): UnorderedSystemsReport {
    return {
        ticks,
        unordered: unorderedSystems(world, recorder).map(({group, first, second, shared, sharedResources}) => ({
            group: group.constructor.name,
            first: first.constructor.name,
            second: second.constructor.name,
            shared: shared.map(({type, firstWrites, secondWrites}) => ({component: type.ctor.name, first: useOf(firstWrites), second: useOf(secondWrites)})),
            sharedResources: sharedResources.map(({type, firstWrites, secondWrites}) => ({resource: type.name, first: useOf(firstWrites), second: useOf(secondWrites)})),
        })),
        notSeenRunning: systemsNotSeenRunning(world, recorder).map(system => system.constructor.name).sort(),
        notChecked: NOT_CHECKED,
        resourcesNotDeclared: systemsWithUndeclaredResources(world).map(system => system.constructor.name).sort(),
    };
}

function useNode(name: string, {first, second}: Pick<SharedComponentEntry, "first" | "second">): TextNode {
    return textNode(`${name}: the first ${first}, the second ${second}`);
}

function pairNode({first, second, shared, sharedResources}: UnorderedSystemsEntry): TextNode {
    return textNode(`${first} runs before ${second}`, [...shared.map(entry => useNode(entry.component, entry)), ...sharedResources.map(entry => useNode(`resource ${entry.resource}`, entry))]);
}

export function unorderedSystemsNodes({ticks, unordered, notSeenRunning, notChecked, resourcesNotDeclared}: UnorderedSystemsReport): TextNode[] {
    const groups = [...new Set(unordered.map(entry => entry.group))];
    const notRun = notSeenRunning.length === 0 ? [] : [textNode(`systems that did nothing with their queries in ${ticks} ticks`, notSeenRunning.map(name => textNode(name)))];
    const undeclared = resourcesNotDeclared.length === 0 ? [] : [textNode(UNDECLARED_RESOURCES, resourcesNotDeclared.map(name => textNode(name)))];
    return [
        ...(groups.length === 0 ? [textNode(NOTHING_UNORDERED)] : groups.map(group => textNode(group, unordered.filter(entry => entry.group === group).map(pairNode)))),
        textNode("not checked", [...notChecked.map(text => textNode(text)), ...notRun, ...undeclared]),
    ];
}
