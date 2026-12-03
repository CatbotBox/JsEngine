import type {UiJustify, UiLayout, UiSize, UiSizeMode} from "@jsengine/engine/ui";

export type EditorAppSpacingName =
    | "menuBar"
    | "menuTitles"
    | "toolbar"
    | "toolbarGroup"
    | "panelHeader"
    | "searchRow"
    | "hierarchyTree"
    | "entityHeader"
    | "inspectorBody"
    | "panelToolbar"
    | "consoleList"
    | "folderTree"
    | "projectBody"
    | "projectGrid"
    | "consoleSearch"
    | "addComponentRow"
    | "addComponentButton";

export interface EditorAppLayoutSpacing {
    readonly paddingLeft?: number;
    readonly paddingRight?: number;
    readonly paddingTop?: number;
    readonly paddingBottom?: number;
    readonly gap?: number;
    readonly justify?: UiJustify;
}

export interface EditorAppSizeSpacing {
    readonly widthMode?: UiSizeMode;
    readonly width?: number;
    readonly minWidth?: number;
    readonly heightMode?: UiSizeMode;
}

export interface EditorAppListSpacing {
    readonly rowHeight: number;
    readonly rows: EditorAppLayoutSpacing;
}

export interface EditorAppButtonSpacing {
    readonly paddingX: number;
    readonly paddingY: number;
}

export interface EditorAppSpacing {
    readonly layout?: EditorAppLayoutSpacing;
    readonly buttons?: EditorAppButtonSpacing;
    readonly list?: EditorAppListSpacing;
    readonly treeIndent?: number;
    readonly gridCellWidth?: number;
    readonly fixedWidth?: number;
    readonly size?: EditorAppSizeSpacing;
}

export type EditorAppSpacings = Readonly<Partial<Record<EditorAppSpacingName, EditorAppSpacing>>>;

export const EDITOR_APP_SPACING_NAMES: readonly EditorAppSpacingName[] = [
    "menuBar", "menuTitles", "toolbar", "toolbarGroup", "panelHeader", "searchRow", "hierarchyTree", "entityHeader", "inspectorBody", "panelToolbar",
    "consoleList", "folderTree", "projectBody", "projectGrid", "consoleSearch", "addComponentRow", "addComponentButton",
];

const LAYOUT_KEYS = ["paddingLeft", "paddingRight", "paddingTop", "paddingBottom", "gap", "justify"] as const satisfies readonly (keyof EditorAppLayoutSpacing)[];
const SIZE_KEYS = ["widthMode", "width", "minWidth", "heightMode"] as const satisfies readonly (keyof EditorAppSizeSpacing)[];

export function lookSpacingNamed(spacing: string): EditorAppSpacingName {
    if (!(EDITOR_APP_SPACING_NAMES as readonly string[]).includes(spacing)) {
        throw new Error(`EditorAppLookSpacing names "${spacing}", which is not one of the spacings ${EDITOR_APP_SPACING_NAMES.join(", ")}`);
    }
    return spacing as EditorAppSpacingName;
}

function assignedFields<Target extends object, Key extends keyof Target>(target: Target, spacing: Readonly<Partial<Pick<Target, Key>>>, keys: readonly Key[]): boolean {
    let changed = false;
    for (const key of keys) {
        const value = spacing[key];
        if (value === undefined || target[key] === value) continue;
        target[key] = value as Target[Key];
        changed = true;
    }
    return changed;
}

export function spacedLayout(layout: UiLayout, spacing: EditorAppLayoutSpacing): boolean {
    return assignedFields(layout, spacing, LAYOUT_KEYS);
}

export function spacedSize(size: UiSize, spacing: EditorAppSizeSpacing): boolean {
    return assignedFields(size, spacing, SIZE_KEYS);
}
