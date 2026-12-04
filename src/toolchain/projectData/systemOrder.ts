import {SystemGroup} from "../../engine/core";
import type {System} from "../../engine/core";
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

export function systemOrderNode(entry: SystemOrderEntry): TextNode {
    return textNode(entry.enabled ? entry.name : entry.name + DISABLED_MARK, (entry.systems ?? []).map(systemOrderNode));
}
