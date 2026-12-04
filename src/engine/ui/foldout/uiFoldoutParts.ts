import type {Component, Entity, EntityManager} from "../../core";
import {Parent} from "../../translation/parent";
import {UiBox} from "../node/uiBox";
import {UiFocusable} from "../input/uiFocusable";
import {UI_FOLDOUT_PART_ROLES, UiFoldoutPart} from "./uiFoldoutPart";
import type {UiFoldoutPartRole} from "./uiFoldoutPart";
import type {UiFoldoutTheme} from "./uiFoldoutTheme";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiSize} from "../node/uiSize";
import {resolvedColor} from "../node/uiStyleOverrides";
import {UiText} from "../node/uiText";
import type {UiFoldout} from "./uiFoldout";

const FILL_WEIGHT = 1;
const NO_GAP_COLUMNS = 0;
const GAP_CHARACTER = " ";
const UNNAMED_FOLDOUT = "foldout";

function foldoutPart(foldout: Entity, role: UiFoldoutPartRole): UiFoldoutPart {
    const part = new UiFoldoutPart();
    part.foldout = foldout;
    part.role = role;
    return part;
}

function fillWidth(): UiSize {
    const size = new UiSize();
    size.widthMode = "fill";
    size.width = FILL_WEIGHT;
    return size;
}

export function foldoutTitleText(theme: Readonly<UiFoldoutTheme>, open: boolean, label: string): string {
    const glyph = open ? theme.openGlyph : theme.closedGlyph;
    return glyph + GAP_CHARACTER.repeat(Math.max(NO_GAP_COLUMNS, theme.glyphGap)) + label;
}

export function styleFoldoutHeader(theme: Readonly<UiFoldoutTheme>, layout: UiLayout, box: UiBox): boolean {
    if (layout.direction === "row" && layout.gap === theme.trailingGap && box.background === theme.headerBackground
        && box.hoveredBackground === theme.hoveredHeaderBackground && box.focusedBackground === theme.focusedHeaderBackground
        && layout.paddingLeft === theme.headerPaddingLeft && layout.paddingRight === theme.headerPaddingRight
        && layout.paddingTop === theme.headerPaddingY && layout.paddingBottom === theme.headerPaddingY) return false;
    layout.direction = "row";
    layout.gap = theme.trailingGap;
    layout.paddingLeft = theme.headerPaddingLeft;
    layout.paddingRight = theme.headerPaddingRight;
    layout.paddingTop = theme.headerPaddingY;
    layout.paddingBottom = theme.headerPaddingY;
    box.background = theme.headerBackground;
    box.hoveredBackground = theme.hoveredHeaderBackground;
    box.focusedBackground = theme.focusedHeaderBackground;
    return true;
}

export type FoldoutTitle = Readonly<Pick<UiFoldout, "open" | "label" | "titleForeground">>;

export function styleFoldoutTitle(theme: Readonly<UiFoldoutTheme>, foldout: FoldoutTitle, text: UiText): boolean {
    const shown = foldoutTitleText(theme, foldout.open, foldout.label), foreground = resolvedColor(foldout.titleForeground, theme.titleForeground);
    if (text.text === shown && text.foreground === foreground) return false;
    text.text = shown;
    text.foreground = foreground;
    return true;
}

export function foldoutPartName(entityManager: EntityManager, foldout: Entity, role: UiFoldoutPartRole): string {
    return `${entityManager.nameOf(foldout) ?? UNNAMED_FOLDOUT}.${role}`;
}

export function foldoutHeaderComponents(theme: Readonly<UiFoldoutTheme>, foldout: Entity): Component[] {
    const layout = new UiLayout(), box = new UiBox();
    styleFoldoutHeader(theme, layout, box);
    return [foldoutPart(foldout, UI_FOLDOUT_PART_ROLES.header), layout, box, new UiInteractable(), new UiFocusable(), fillWidth(), new Parent(foldout)];
}

export function foldoutTitleComponents(theme: Readonly<UiFoldoutTheme>, foldout: Entity, header: Entity, title: FoldoutTitle): Component[] {
    const text = new UiText();
    styleFoldoutTitle(theme, title, text);
    return [foldoutPart(foldout, UI_FOLDOUT_PART_ROLES.title), text, fillWidth(), new Parent(header)];
}
