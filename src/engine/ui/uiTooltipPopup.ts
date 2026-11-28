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

export function openTooltipPopup(world: World, anchor: Entity, label: string, style: Readonly<UiTooltipStyle>): Entity {
    const popup = new UiPopup();
    popup.anchor = anchor;
    popup.placement = UI_POPUP_PLACEMENTS.below;
    popup.dismissOnOutsidePress = false;
    popup.dismissOnEscape = false;
    const box = new UiBox();
    box.background = style.background;
    box.border = style.border;
    box.borderColor = style.borderColor;
    const text = new UiText();
    text.text = label;
    text.foreground = style.foreground;
    text.wrap = WRAPS_WORDS;
    const layout = new UiLayout();
    layout.paddingLeft = style.paddingX;
    layout.paddingRight = style.paddingX;
    layout.paddingTop = style.paddingY;
    layout.paddingBottom = style.paddingY;
    const size = new UiSize();
    size.maxWidth = style.maxWidth;
    const hitTest = new UiHitTest();
    hitTest.mode = UI_HIT_TEST_MODES.never;
    const name = (world.entityManager.nameOf(anchor) ?? UNNAMED_NODE) + TOOLTIP_NAME_SUFFIX;
    return world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer().createEntity(name, [popup, box, text, layout, size, hitTest]);
}
