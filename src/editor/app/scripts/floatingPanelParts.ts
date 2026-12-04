import {commandBufferOf, NULL_ENTITY} from "@jsengine/engine/core";
import type {Component, Entity, World} from "@jsengine/engine/core";
import {Children} from "@jsengine/engine/translation";
import {modalThemeOf, tabsThemeOf, UI_BORDER_INSET_UNITS, UiBlocksGameInput, UiBox, UiInteractable, UiLayout, UiOffset, UiSize, UiSortOrder, UiText} from "@jsengine/engine/ui";
import type {DockSize} from "@jsengine/engine/ui";
import {editorAppLookOf} from "./editorAppLook";
import {cssPxAcross, cssPxDown} from "./editorCssLengths";
import {EDITOR_CSS_PX} from "./editorCssShapes";
import {EditorAppFloatingPanel, EditorAppFloatingPanelPart, FLOATING_PANEL_PARTS} from "./floatingPanelComponents";
import type {FloatingPanelPartKind} from "./floatingPanelComponents";
import {UiTreeBuilder} from "./uiTreeBuilder";
import {windowBarUnderline, windowDialogOutline} from "./windowBoxPaints";

export interface FloatingPanelEntities {
    readonly root: Entity;
    readonly title: Entity;
    readonly titleText: Entity;
    readonly close: Entity;
    readonly body: Entity;
    readonly grip: Entity;
    contentParent: Entity;
}

export const FLOATING_PANEL_TITLE_ROWS = 1;

const NO_INSET = 0;
const FILL = 1;
const BOTTOM_RIGHT = 1;
const NAME_PREFIX = "floatingPanel";

export function floatingPanelInset(world: World): number {
    return modalThemeOf(world).border === "none" ? NO_INSET : UI_BORDER_INSET_UNITS;
}

export function floatingPanelChrome(world: World): DockSize {
    const inset = floatingPanelInset(world);
    return {width: inset + inset, height: inset + inset + FLOATING_PANEL_TITLE_ROWS};
}

function partOf(panel: string, part: FloatingPanelPartKind): EditorAppFloatingPanelPart {
    return Object.assign(new EditorAppFloatingPanelPart(), {panel, part});
}

function outlinedLayout(): UiLayout {
    const across = cssPxAcross(EDITOR_CSS_PX.hairline), down = cssPxDown(EDITOR_CSS_PX.hairline);
    return Object.assign(new UiLayout(), {direction: "column", paddingLeft: across, paddingRight: across, paddingTop: down, paddingBottom: down});
}

function rootParts(world: World, panel: string): Component[] {
    const modal = modalThemeOf(world), outlined = editorAppLookOf(world).kind === "window";
    const box = Object.assign(new UiBox(), {background: modal.background, border: modal.border, borderColor: modal.borderColor});
    const parts: Component[] = [
        Object.assign(new EditorAppFloatingPanel(), {panel}), new UiOffset(), Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed"}),
        outlined ? outlinedLayout() : Object.assign(new UiLayout(), {direction: "column"}), box, new UiSortOrder(), new UiBlocksGameInput(),
    ];
    if (outlined) parts.push(windowDialogOutline());
    return parts;
}

function titleParts(world: World, panel: string): Component[] {
    const look = editorAppLookOf(world), paddingX = tabsThemeOf(world).paddingX;
    const parts: Component[] = [
        partOf(panel, FLOATING_PANEL_PARTS.title), Object.assign(new UiLayout(), {direction: "row", align: "center", paddingLeft: paddingX, paddingRight: paddingX}),
        Object.assign(new UiSize(), {widthMode: "fill", width: FILL, heightMode: "fixed", height: FLOATING_PANEL_TITLE_ROWS}),
        Object.assign(new UiBox(), {background: look.roles.raisedButton}), Object.assign(new UiInteractable(), {click: true, drag: true}),
    ];
    if (look.kind === "window") parts.push(windowBarUnderline());
    return parts;
}

export function createFloatingPanelParts(world: World, panel: string): FloatingPanelEntities {
    const name = `${NAME_PREFIX}.${panel}`, tree = new UiTreeBuilder(world, name), look = editorAppLookOf(world), tabs = tabsThemeOf(world);
    const root = commandBufferOf(world).createEntity(name, rootParts(world, panel));
    const title = tree.add(root, "title", titleParts(world, panel));
    const titleText = tree.add(title, "text", [Object.assign(new UiText(), {foreground: look.text}), Object.assign(new UiSize(), {widthMode: "fill", width: FILL})]);
    const close = tree.add(title, "close", [
        partOf(panel, FLOATING_PANEL_PARTS.close), Object.assign(new UiText(), {text: tabs.closeGlyph, foreground: look.text}),
        Object.assign(new UiBox(), {hoveredBackground: tabs.hoveredBackground}), new UiInteractable(),
    ]);
    const body = tree.add(root, "body", [
        partOf(panel, FLOATING_PANEL_PARTS.body), Object.assign(new UiLayout(), {direction: "column", clip: true}),
        Object.assign(new UiSize(), {widthMode: "fill", width: FILL, heightMode: "fill", height: FILL}), new Children(),
    ]);
    const inset = floatingPanelInset(world);
    const grip = tree.add(root, "grip", [
        partOf(panel, FLOATING_PANEL_PARTS.grip), Object.assign(new UiText(), {text: look.glyphs.resizeGrip, foreground: look.text}),
        Object.assign(new UiOffset(), {anchorX: BOTTOM_RIGHT, anchorY: BOTTOM_RIGHT, x: inset, y: inset}), Object.assign(new UiInteractable(), {click: false, drag: true}),
    ]);
    tree.finish();
    return {root, title, titleText, close, body, grip, contentParent: NULL_ENTITY};
}
