import {SystemGroup} from "../../engine/core";
import type {System} from "../../engine/core";
import {usageError} from "../cliArguments";
import {textNode} from "./textTree";
import type {TextNode} from "./textTree";

export interface SystemOrderEntry {
    readonly name: string;
    readonly enabled: boolean;
    readonly systems?: readonly SystemOrderEntry[];
}

const DISABLED_MARK = " [disabled]";

export function systemOrderEntries(group: SystemGroup): SystemOrderEntry[] {
    return group.systems.map(systemOrderEntry);
}

function systemOrderEntry(system: System): SystemOrderEntry {
    const entry = {name: system.constructor.name, enabled: system.enabled};
    return system instanceof SystemGroup ? {...entry, systems: systemOrderEntries(system)} : entry;
}

function matchingEntries(entries: readonly SystemOrderEntry[], lowerText: string): SystemOrderEntry[] {
    return entries.flatMap(entry => {
        if (entry.name.toLowerCase().includes(lowerText)) return [entry];
        const systems = matchingEntries(entry.systems ?? [], lowerText);
        return systems.length === 0 ? [] : [{...entry, systems}];
    });
}

export function systemsWith(entries: readonly SystemOrderEntry[], text: string): SystemOrderEntry[] {
    const found = matchingEntries(entries, text.toLowerCase());
    if (found.length === 0) throw usageError(`no system or group that runs has "${text}" in its name`);
    return found;
}

export function systemOrderNode(entry: SystemOrderEntry): TextNode {
    return textNode(entry.enabled ? entry.name : entry.name + DISABLED_MARK, (entry.systems ?? []).map(systemOrderNode));
}
