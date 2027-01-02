import type {World} from "@jsengine/engine/core";
import {activeRenderBackend} from "@jsengine/engine/rendering";
import type {RenderBackendKind, TextColor} from "@jsengine/engine/rendering";
import type {UiAlign, UiScroll} from "@jsengine/engine/ui";
import type {CodeAreaColors} from "@jsengine/engine/ui/codeArea";
import type {UiCurveGraph} from "@jsengine/engine/ui/curve";
import type {UiToastLook} from "@jsengine/engine/ui/notice";
import type {EditorConsoleLevel} from "../../editorProtocol";
import type {EditorNoticeLevel} from "../../model/editorSession";
import type {EditorAppBlueprintLook} from "./blueprintLook";
import {CELLS_APP_LOOK} from "./cellsAppLook";
import type {EditorAppSpacings} from "./lookSpacing";
import type {PictureBox} from "./projectItemLook";
import {WINDOW_APP_LOOK} from "./windowAppLook";

export type EditorAppLookKind = "cells" | "window";

export type EditorAppLookRoleName = "surface" | "bar" | "panel" | "field" | "nativeField" | "raisedButton" | "heading" | "note" | "overlay";

export type EditorAppToastColors = Pick<UiToastLook, "foreground" | "borderColor">;

export interface EditorAppTextFieldLook {
    readonly foreground: TextColor;
    readonly placeholderColor: TextColor;
    readonly selectionBackground: TextColor;
    readonly caretColor: TextColor;
}

export interface EditorAppGlyphs {
    readonly moveUp: string;
    readonly moveDown: string;
    readonly removeItem: string;
    readonly componentMenu: string;
    readonly pickEntity: string;
    readonly resizeGrip: string;
}

export interface EditorAppProjectItemLook {
    readonly badgeWidth: number;
    readonly badgeHeight: number;
    readonly badgeCornerRadius: number;
    readonly itemCornerRadius: number;
    readonly startSceneBorderOrNone: TextColor | undefined;
    readonly startSceneOutlineOrNone: TextColor | undefined;
    readonly pictureOrNone: PictureBox | undefined;
}

export interface EditorAppInspectorLook {
    readonly labelColumns: number;
    readonly columnGap: number;
    readonly rowPaddingX: number;
    readonly rowGap: number;
    readonly foldoutPaddingBottom: number;
    readonly pickPaddingX: number;
    readonly rowAlign: UiAlign;
}

export interface EditorAppConsoleColumns {
    readonly marker: number;
    readonly time: number;
}

export type EditorAppFieldLabelPlacement = "beside" | "above";

export interface EditorAppDialogLook {
    readonly fieldLabels: EditorAppFieldLabelPlacement;
    readonly fieldGap: number;
    readonly contentWidthOrNone: number | undefined;
}

export interface EditorAppConsoleFilterColors {
    readonly foreground: TextColor;
    readonly background: TextColor;
    readonly borderColor: TextColor;
    readonly countBackground: TextColor;
    readonly counts: Readonly<Record<EditorConsoleLevel, TextColor>>;
}

export interface EditorAppConsoleFilterLook {
    readonly searchPlaceholder: TextColor;
    readonly shown: EditorAppConsoleFilterColors;
    readonly hidden: EditorAppConsoleFilterColors;
    readonly countGap: number;
    readonly countPaddingX: number;
    readonly countMinWidth: number;
    readonly countHeight: number;
    readonly countCornerRadius: number;
}

export interface EditorAppButtonColors {
    readonly background: TextColor;
    readonly hoveredBackground: TextColor;
    readonly pressedBackground: TextColor;
    readonly focusedBackground: TextColor;
    readonly borderColor: TextColor;
    readonly hoveredBorderColor: TextColor;
}

export type EditorAppCurveGraphColors = Partial<Pick<UiCurveGraph, "curveColor" | "disabledColor" | "guideColor" | "keyColor" | "selectedKeyColor" | "handleColor">>;

export interface EditorAppSettingsFormLook {
    readonly contentWidth: number;
    readonly labelWidth: number;
    readonly columnGap: number;
    readonly rowGap: number;
    readonly hintGap: number;
    readonly sectionGap: number;
}

export interface EditorAppCodeLook {
    readonly colors: CodeAreaColors;
    readonly scrollbarOrNone: Pick<UiScroll, "trackColor" | "thumbColor"> | undefined;
}

export interface EditorAppLook {
    readonly kind: EditorAppLookKind;
    readonly baseUiScale: number;
    readonly fieldCornerRadius: number;
    readonly fieldPaddingX: number;
    readonly fieldPaddingY: number;
    readonly roles: Readonly<Record<EditorAppLookRoleName, TextColor>>;
    readonly consoleLevels: Readonly<Record<EditorConsoleLevel, TextColor>>;
    readonly toasts: Readonly<Record<EditorNoticeLevel, EditorAppToastColors>>;
    readonly text: TextColor;
    readonly note: TextColor;
    readonly problem: TextColor;
    readonly warning: TextColor;
    readonly fieldLabel: TextColor;
    readonly fieldBackground: TextColor;
    readonly focusedFieldBackground: TextColor;
    readonly toolbarChecked: TextColor;
    readonly textFieldOrNone: EditorAppTextFieldLook | undefined;
    readonly glyphs: EditorAppGlyphs;
    readonly chevronColorOrNone: TextColor | undefined;
    readonly projectItem: EditorAppProjectItemLook;
    readonly spacings: EditorAppSpacings;
    readonly inspector: EditorAppInspectorLook;
    readonly dialog: EditorAppDialogLook;
    readonly readOnlyBadgeOrNone: string | undefined;
    readonly settingsFormOrNone: EditorAppSettingsFormLook | undefined;
    readonly primaryButtonOrNone: Partial<EditorAppButtonColors> | undefined;
    readonly dropdownButtonOrNone: EditorAppButtonColors | undefined;
    readonly inferredBadgeOrNone: string | undefined;
    readonly listAddTextOrNone: string | undefined;
    readonly consoleColumnsOrNone: EditorAppConsoleColumns | undefined;
    readonly consoleFiltersOrNone: EditorAppConsoleFilterLook | undefined;
    readonly consoleDividerOrNone: TextColor | undefined;
    readonly folderPictureOrNone: PictureBox | undefined;
    readonly startSceneSuffix: string;
    readonly floatingPanelStep: number;
    readonly blueprint: EditorAppBlueprintLook;
    readonly code: EditorAppCodeLook;
    readonly curveGraphColors: EditorAppCurveGraphColors;
    hierarchyCountText(entityCount: number): string;
}

export const WINDOW_LOOK_BACKENDS: readonly RenderBackendKind[] = ["pixels", "gpu"];

export function editorAppLookKindOf(world: World): EditorAppLookKind {
    const backend = activeRenderBackend(world);
    return backend !== undefined && WINDOW_LOOK_BACKENDS.includes(backend) ? "window" : "cells";
}

export function editorAppLookOf(world: World): EditorAppLook {
    return editorAppLookKindOf(world) === "window" ? WINDOW_APP_LOOK : CELLS_APP_LOOK;
}
