import {EntityCommandBufferSystem} from "../core";
import type {Entity, World} from "../core";
import {UiBox} from "./uiBox";
import {UI_HIT_TEST_MODES, UiHitTest} from "./uiHitTest";
import {UiLayout} from "./uiLayout";
import {UI_POPUP_PLACEMENTS, UiPopup} from "./uiPopup";
import {UiSize} from "./uiSize";
import {UiText} from "./uiText";
import {builtInUiTheme, UiTheme} from "./uiTheme";
import type {UiTooltipStyle} from "./uiTooltipStyle";

const UNNAMED_NODE = "node";
const TOOLTIP_NAME_SUFFIX = ".tooltip";
const WRAPS_WORDS = "word";

export function tooltipStyleOf(world: World): Readonly<UiTooltipStyle> {
    return (world.resources.tryGet(UiTheme) ?? builtInUiTheme()).tooltip;
}

function applyTooltipLook(box: UiBox, text: UiText, layout: UiLayout, size: UiSize, style: Readonly<UiTooltipStyle>): void {
    if (box.background !== style.background) box.background = style.background;
    if (box.border !== style.border) box.border = style.border;
    if (box.borderColor !== style.borderColor) box.borderColor = style.borderColor;
    if (text.foreground !== style.foreground) text.foreground = style.foreground;
    if (layout.paddingLeft !== style.paddingX || layout.paddingRight !== style.paddingX) {
        layout.paddingLeft = style.paddingX;
        layout.paddingRight = style.paddingX;
    }
    if (layout.paddingTop !== style.paddingY || layout.paddingBottom !== style.paddingY) {
        layout.paddingTop = style.paddingY;
        layout.paddingBottom = style.paddingY;
    }
    if (size.maxWidth !== style.maxWidth) size.maxWidth = style.maxWidth;
}

export function restyleTooltipPopup(world: World, popup: Entity, style: Readonly<UiTooltipStyle>): void {
    const entityManager = world.entityManager;
    const box = entityManager.getComponent<UiBox>(popup, UiBox), text = entityManager.getComponent<UiText>(popup, UiText);
    const layout = entityManager.getComponent<UiLayout>(popup, UiLayout), size = entityManager.getComponent<UiSize>(popup, UiSize);
    if (box !== undefined && text !== undefined && layout !== undefined && size !== undefined) applyTooltipLook(box, text, layout, size, style);
}

export function openTooltipPopup(world: World, anchor: Entity, label: string, style: Readonly<UiTooltipStyle>): Entity {
    const popup = new UiPopup();
    popup.anchor = anchor;
    popup.placement = UI_POPUP_PLACEMENTS.below;
    popup.dismissOnOutsidePress = false;
    popup.dismissOnEscape = false;
    const box = new UiBox(), text = new UiText(), layout = new UiLayout(), size = new UiSize();
    text.text = label;
    text.wrap = WRAPS_WORDS;
    applyTooltipLook(box, text, layout, size, style);
    const hitTest = new UiHitTest();
    hitTest.mode = UI_HIT_TEST_MODES.never;
    const name = (world.entityManager.nameOf(anchor) ?? UNNAMED_NODE) + TOOLTIP_NAME_SUFFIX;
    return world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer().createEntity(name, [popup, box, text, layout, size, hitTest]);
}
