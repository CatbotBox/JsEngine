import type {Component, Entity} from "../../core";
import {Parent} from "../../translation/parent";
import {UI_HIT_TEST_MODES, UiHitTest} from "../input/uiHitTest";
import {UiOffset} from "../node/uiOffset";
import {UiSize} from "../node/uiSize";
import type {RichTextLinkArea, RichTextLinkRun} from "./richTextFlow";
import {UiRichTextLink, UiRichTextLinkPiece} from "./uiRichTextLink";

const LINK_HEIGHT_UNITS = 1;
const NO_UNITS = 0;

function fixedSize(): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: NO_UNITS, height: NO_UNITS});
}

export function richTextLinkComponents(richText: Entity, {link, spanIndex}: RichTextLinkRun): Component[] {
    return [Object.assign(new UiRichTextLink(), {richText, link, spanIndex}), new UiOffset(), fixedSize(), new Parent(richText)];
}

export function richTextLinkPieceComponents(richText: Entity, link: Entity): Component[] {
    const hitTest = Object.assign(new UiHitTest(), {mode: UI_HIT_TEST_MODES.always});
    return [Object.assign(new UiRichTextLinkPiece(), {richText, link}), hitTest, new UiOffset(), fixedSize(), new Parent(link)];
}

export function placeAt(offset: UiOffset, size: UiSize, area: RichTextLinkArea, originOrNone: RichTextLinkArea | undefined): void {
    offset.x = area.x - (originOrNone?.x ?? NO_UNITS);
    offset.y = area.row - (originOrNone?.row ?? NO_UNITS);
    size.width = area.width;
    size.height = LINK_HEIGHT_UNITS;
}

export function hideLink(size: UiSize): void {
    size.width = NO_UNITS;
    size.height = NO_UNITS;
}
