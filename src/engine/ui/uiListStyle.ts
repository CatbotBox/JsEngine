import {TextColor} from "../rendering/textColor";

export type UiListRowColorKey =
    | "rowForeground"
    | "rowBackground"
    | "hoveredRowBackground"
    | "selectedRowForeground"
    | "selectedRowBackground"
    | "focusedSelectedRowForeground"
    | "focusedSelectedRowBackground"
    | "cursorRowForeground"
    | "cursorRowBackground";

export const UI_LIST_ROW_COLOR_KEYS: readonly UiListRowColorKey[] = [
    "rowForeground",
    "rowBackground",
    "hoveredRowBackground",
    "selectedRowForeground",
    "selectedRowBackground",
    "focusedSelectedRowForeground",
    "focusedSelectedRowBackground",
    "cursorRowForeground",
    "cursorRowBackground",
];

export class UiListStyle {
    public rowForeground: TextColor = TextColor.DEFAULT;
    public rowBackground: TextColor = TextColor.DEFAULT;
    public hoveredRowBackground: TextColor = TextColor.BRIGHT_BLACK;
    public selectedRowForeground: TextColor = TextColor.BRIGHT_WHITE;
    public selectedRowBackground: TextColor = TextColor.BRIGHT_BLACK;
    public focusedSelectedRowForeground: TextColor = TextColor.BRIGHT_WHITE;
    public focusedSelectedRowBackground: TextColor = TextColor.BLUE;
    public cursorRowForeground: TextColor = TextColor.BRIGHT_YELLOW;
    public cursorRowBackground: TextColor = TextColor.DEFAULT;
}

export function sameListStyle(a: Readonly<UiListStyle>, b: Readonly<UiListStyle>): boolean {
    for (const key of UI_LIST_ROW_COLOR_KEYS) {
        if (a[key] !== b[key]) return false;
    }
    return true;
}

export function copyListStyle(target: UiListStyle, source: Readonly<UiListStyle>): void {
    for (const key of UI_LIST_ROW_COLOR_KEYS) target[key] = source[key];
}
