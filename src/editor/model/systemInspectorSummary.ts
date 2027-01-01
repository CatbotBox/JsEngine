import type {EditorSharedComponent, EditorSystemDetails, EditorSystemNode, EditorSystemQuery, EditorUnorderedSystem} from "../editorProtocol";
import type {ChipAccess} from "./entitySystemsPanel";
import {averageMsText, directChildNames, isRunningSystem, systemKindText, systemStateText} from "./systemTree";

export type SystemSummaryRow =
    | {readonly kind: "state", readonly label: string, readonly text: string, readonly running: boolean}
    | {readonly kind: "text", readonly label: string, readonly text: string}
    | {readonly kind: "links", readonly label: string, readonly names: readonly string[]};

interface SystemInspectorSummary {
    readonly name: string;
    readonly kindText: string;
    readonly kindLinkOrNone: string | undefined;
    readonly rows: readonly SystemSummaryRow[];
    readonly childrenOrNone: readonly string[] | undefined;
    readonly showsQueries: boolean;
}

export type SystemQueryLineLabel = "requires" | "excludes" | "stream";

export interface SystemQueryChip {
    readonly typeName: string;
    readonly access: ChipAccess;
}

interface SystemQueryLine {
    readonly label: SystemQueryLineLabel;
    readonly chips: readonly SystemQueryChip[];
}

export type SharedUseLabel = "both write" | "this one writes" | "the other writes";

export interface SharedUseLine {
    readonly label: SharedUseLabel;
    readonly chips: readonly SystemQueryChip[];
}

export interface UnorderedSystemLines {
    readonly name: string;
    readonly orderText: string;
    readonly uses: readonly SharedUseLine[];
}

export const SYSTEM_DETAILS_LOADING_TEXT = "Loading…";
export const NO_LINKED_SYSTEMS_TEXT = "none";
export const NO_QUERIES_TEXT = "No queries.";
export const CHILDREN_SECTION_TITLE = "Children";
export const QUERIES_SECTION_TITLE = "Queries";
export const UNSTATED_ORDER_SECTION_TITLE = "Order not stated";
export const ORDER_BLIND_SPOTS_TEXT = "Not checked: getComponent, ComponentLookup and resources a system does not declare.";
export const ORDER_NOT_CHECKED_TEXT = "order known once it uses its queries";
export const NOTHING_RECORDED_TEXT = "read/write and order known once it uses its queries";
export const RUNS_BEFORE_TEXT = "runs before this one";
export const RUNS_AFTER_TEXT = "runs after this one";

const UPDATED_LAST_ROW: SystemSummaryRow = {kind: "text", label: "Last", text: "after all others in its group"};
const RESOURCE_CHIP_SUFFIX = " (resource)";
const FIRST_QUERY_NUMBER = 1;
const NO_CHILDREN: readonly string[] = [];

export function systemInspectorKey(name: string, details: EditorSystemDetails | undefined, tree: readonly EditorSystemNode[] | undefined): string {
    const children = details?.isGroup === true ? directChildNames(tree ?? [], details.name) : NO_CHILDREN;
    return JSON.stringify([name, details ?? null, children]);
}

export function systemInspectorSummary(details: EditorSystemDetails, tree: readonly EditorSystemNode[] | undefined): SystemInspectorSummary {
    return {
        name: details.name,
        kindText: systemKindText(details),
        kindLinkOrNone: details.rerunOf,
        rows: [
            {kind: "state", label: "State", text: systemStateText(details), running: isRunningSystem(details)},
            {kind: "text", label: "Average", text: averageMsText(details.averageMs)},
            {kind: "links", label: "Group", names: details.groupPath},
            {kind: "links", label: "After", names: details.updateAfter},
            {kind: "links", label: "Before", names: details.updateBefore},
            ...(details.updateLast ? [UPDATED_LAST_ROW] : []),
        ],
        childrenOrNone: details.isGroup ? directChildNames(tree ?? [], details.name) : undefined,
        showsQueries: !details.isGroup || details.queries.length > 0,
    };
}

export function systemQueryTitle(index: number): string {
    return `Query ${index + FIRST_QUERY_NUMBER}`;
}

function chipsOf(typeNames: readonly string[], access: ChipAccess): SystemQueryChip[] {
    return typeNames.map(typeName => ({typeName, access}));
}

export function systemQueryLines(query: EditorSystemQuery): SystemQueryLine[] {
    const lines: SystemQueryLine[] = [
        {label: "requires", chips: chipsOf(query.required, "required")},
        {label: "excludes", chips: chipsOf(query.excluded, "excluded")},
        ...query.streams.map((stream): SystemQueryLine => ({label: "stream", chips: [...chipsOf(stream.write, "write"), ...chipsOf(stream.read, "read"), ...chipsOf(stream.optional, "optional")]})),
    ];
    return lines.filter(line => line.chips.length > 0);
}

function sharedUseLine(label: SharedUseLabel, access: ChipAccess, components: readonly EditorSharedComponent[]): SharedUseLine {
    return {label, chips: chipsOf(components.map(component => component.isResource === true ? component.typeName + RESOURCE_CHIP_SUFFIX : component.typeName), access)};
}

export function unorderedSystemLines({name, runsFirst, shared}: EditorUnorderedSystem): UnorderedSystemLines {
    const uses = [
        sharedUseLine("both write", "write", shared.filter(component => component.writes && component.otherWrites)),
        sharedUseLine("this one writes", "write", shared.filter(component => component.writes && !component.otherWrites)),
        sharedUseLine("the other writes", "read", shared.filter(component => !component.writes)),
    ];
    return {name, orderText: runsFirst ? RUNS_BEFORE_TEXT : RUNS_AFTER_TEXT, uses: uses.filter(line => line.chips.length > 0)};
}

export function queriesNoteOf(details: Pick<EditorSystemDetails, "accessRecorded" | "orderChecked">): string | undefined {
    if (!details.accessRecorded) return NOTHING_RECORDED_TEXT;
    return details.orderChecked ? undefined : ORDER_NOT_CHECKED_TEXT;
}
