import type {UiLayout} from "@jsengine/engine/ui";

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
    | "projectGrid";

export interface EditorAppLayoutSpacing {
    readonly paddingLeft?: number;
    readonly paddingRight?: number;
    readonly paddingTop?: number;
    readonly paddingBottom?: number;
    readonly gap?: number;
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
}

export type EditorAppSpacings = Readonly<Partial<Record<EditorAppSpacingName, EditorAppSpacing>>>;

export const EDITOR_APP_SPACING_NAMES: readonly EditorAppSpacingName[] = [
    "menuBar", "menuTitles", "toolbar", "toolbarGroup", "panelHeader", "searchRow", "hierarchyTree", "entityHeader", "inspectorBody", "panelToolbar",
    "consoleList", "folderTree", "projectBody", "projectGrid",
];

const LAYOUT_KEYS: readonly (keyof EditorAppLayoutSpacing)[] = ["paddingLeft", "paddingRight", "paddingTop", "paddingBottom", "gap"];

export function lookSpacingNamed(spacing: string): EditorAppSpacingName {
    if (!(EDITOR_APP_SPACING_NAMES as readonly string[]).includes(spacing)) {
        throw new Error(`EditorAppLookSpacing names "${spacing}", which is not one of the spacings ${EDITOR_APP_SPACING_NAMES.join(", ")}`);
    }
    return spacing as EditorAppSpacingName;
}

export function spacedLayout(layout: UiLayout, spacing: EditorAppLayoutSpacing): boolean {
    let changed = false;
    for (const key of LAYOUT_KEYS) {
        const value = spacing[key];
        if (value === undefined || layout[key] === value) continue;
        layout[key] = value;
        changed = true;
    }
    return changed;
}
