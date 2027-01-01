import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {UiBox} from "@jsengine/engine/ui";
import {UiRichText} from "@jsengine/engine/ui/richText";
import {writeInto} from "../look/writeInto";
import {setShown} from "../shell/shellSize";
import type {DocsPalette} from "../../generated/resources";
import {NO_LINK} from "./inlineText";
import type {InlineLook, InlineText} from "./inlineText";

interface InlineColours {
    readonly foreground: TextColor;
    readonly underline: TextColor;
}

function coloursOf(look: InlineLook, isLink: boolean, palette: Readonly<DocsPalette>, own: TextColor): InlineColours {
    if (look === "pointed") return isLink ? {foreground: palette.strong, underline: palette.strong} : {foreground: palette.marked, underline: palette.marked};
    return isLink ? {foreground: palette.link, underline: palette.link} : {foreground: own, underline: palette.quiet};
}

export function paintInlineText(world: World, entity: Entity, inline: InlineText, look: InlineLook, palette: Readonly<DocsPalette>): void {
    const text = world.entityManager.getComponent<UiRichText>(entity, UiRichText)!;
    if (inline.shown === "unpainted") inline.colour = text.spans[0]?.foreground ?? palette.text;
    const {foreground, underline} = coloursOf(look, inline.link !== NO_LINK, palette, inline.colour);
    inline.shown = look;
    text.spans = text.spans.map(span => ({...span, foreground}));
    if (inline.underline === NULL_ENTITY) return;
    setShown(world, inline.underline, look !== "plain");
    writeInto(world, inline.underline, UiBox, {background: underline});
}
