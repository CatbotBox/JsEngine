import type {BlueprintPaletteEntry} from "../../project/blueprintReportApi";

export interface BlueprintPaletteLeaf {
    readonly kind: "leaf";
    readonly label: string;
    readonly entry: BlueprintPaletteEntry;
}

export interface BlueprintPaletteGroup {
    readonly kind: "group";
    readonly label: string;
    readonly children: readonly BlueprintPaletteNode[];
}

export type BlueprintPaletteNode = BlueprintPaletteLeaf | BlueprintPaletteGroup;

export type BlueprintPaletteRow =
    | {readonly kind: "back", readonly text: string, readonly path: readonly string[]}
    | {readonly kind: "group", readonly text: string, readonly path: readonly string[]}
    | {readonly kind: "leaf", readonly text: string, readonly entry: BlueprintPaletteEntry};

export const PALETTE_PATH_SEPARATOR = " › ";
export const PALETTE_GROUP_MARKER = " ▸";
export const PALETTE_BACK_MARKER = "‹ ";
export const TOP_OF_PALETTE: readonly string[] = [];

interface GroupDraft {
    readonly label: string;
    readonly children: (GroupDraft | BlueprintPaletteLeaf)[];
    readonly groups: Map<string, GroupDraft>;
}

const ROOT_LABEL = "";
const NO_SEGMENTS = 0;
const LEAF_SEGMENTS = 1;
const SOLE_LEAF = 1;
const NO_LEAVES = 0;

export function palettePathOf(entry: BlueprintPaletteEntry): readonly string[] {
    const path = entry.path;
    return path === undefined || path.length === NO_SEGMENTS ? [entry.category, entry.title] : path;
}

function draftOf(label: string): GroupDraft {
    return {label, children: [], groups: new Map()};
}

function childDraft(parent: GroupDraft, label: string): GroupDraft {
    const existing = parent.groups.get(label);
    if (existing !== undefined) return existing;
    const created = draftOf(label);
    parent.groups.set(label, created);
    parent.children.push(created);
    return created;
}

function groupOf(draft: GroupDraft): BlueprintPaletteGroup {
    return {kind: "group", label: draft.label, children: draft.children.map(child => "groups" in child ? groupOf(child) : child)};
}

export function paletteTreeOf(entries: readonly BlueprintPaletteEntry[]): BlueprintPaletteGroup {
    const root = draftOf(ROOT_LABEL);
    for (const entry of entries) {
        const path = palettePathOf(entry), groups = path.length - LEAF_SEGMENTS;
        let parent = root;
        for (let at = 0; at < groups; at++) parent = childDraft(parent, path[at]);
        parent.children.push({kind: "leaf", label: path[groups], entry});
    }
    return groupOf(root);
}

function leafCountOf(node: BlueprintPaletteNode): number {
    return node.kind === "leaf" ? SOLE_LEAF : node.children.reduce((count, child) => count + leafCountOf(child), NO_LEAVES);
}

function soleLeafOf(group: BlueprintPaletteGroup): BlueprintPaletteLeaf {
    const labels = [group.label];
    let node: BlueprintPaletteNode = group;
    while (node.kind === "group") {
        const [only]: readonly BlueprintPaletteNode[] = node.children;
        node = only;
        labels.push(node.label);
    }
    return {kind: "leaf", label: labels.join(PALETTE_PATH_SEPARATOR), entry: node.entry};
}

export function collapsedPaletteTree(group: BlueprintPaletteGroup): BlueprintPaletteGroup {
    return {...group, children: group.children.map(child => {
        if (child.kind === "leaf") return child;
        return leafCountOf(child) === SOLE_LEAF ? soleLeafOf(child) : collapsedPaletteTree(child);
    })};
}

function childGroupNamed(group: BlueprintPaletteGroup, label: string): BlueprintPaletteGroup | undefined {
    return group.children.find((child): child is BlueprintPaletteGroup => child.kind === "group" && child.label === label);
}

export function shownPalettePath(root: BlueprintPaletteGroup, path: readonly string[]): readonly string[] {
    const shown: string[] = [];
    let group = root;
    for (const label of path) {
        const child = childGroupNamed(group, label);
        if (child === undefined) break;
        shown.push(label);
        group = child;
    }
    return shown;
}

function groupAt(root: BlueprintPaletteGroup, path: readonly string[]): BlueprintPaletteGroup {
    return shownPalettePath(root, path).reduce((group, label) => childGroupNamed(group, label)!, root);
}

export function parentPalettePath(path: readonly string[]): readonly string[] {
    return path.slice(NO_SEGMENTS, path.length - LEAF_SEGMENTS);
}

export function paletteBrowseRows(root: BlueprintPaletteGroup, path: readonly string[]): readonly BlueprintPaletteRow[] {
    const shown = shownPalettePath(root, path);
    const back: BlueprintPaletteRow[] = shown.length === NO_SEGMENTS ? [] : [{kind: "back", text: PALETTE_BACK_MARKER + shown.join(PALETTE_PATH_SEPARATOR), path: parentPalettePath(shown)}];
    return [...back, ...groupAt(root, shown).children.map((child): BlueprintPaletteRow => child.kind === "group"
        ? {kind: "group", text: child.label + PALETTE_GROUP_MARKER, path: [...shown, child.label]}
        : {kind: "leaf", text: child.label, entry: child.entry})];
}

export function paletteSearchGroupOf(entry: BlueprintPaletteEntry): string {
    const path = palettePathOf(entry);
    return parentPalettePath(path).filter(label => !entry.title.includes(label)).join(PALETTE_PATH_SEPARATOR);
}
