import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {UiBox, UiScroll, UiText, UiTextField} from "@jsengine/engine/ui";
import {ReaderSearchSystem} from "../search/searchSystem";
import {ReaderSystem} from "../shell/readerSystem";
import type {DocsPalette} from "../../generated/resources";
import {Ink} from "./ink";
import {inkOf, paletteOf} from "./readerLook";

function paintInto<Target extends object>(target: Target, colours: Partial<Target>): void {
    for (const key of Object.keys(colours) as (keyof Target)[]) {
        if (target[key] !== colours[key]) target[key] = colours[key]!;
    }
}

export class ReaderInkSystem extends ReaderSystem {
    private readonly _inked = this.createEntityQuery([Ink]);
    private readonly _scrolls = this.createEntityQuery([UiScroll]);
    private _painted: Readonly<DocsPalette> | undefined;
    private _paintedStamp = 0;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderSearchSystem];
    }

    onUpdate(): void {
        const palette = paletteOf(this.world);
        const filter = {filterLastUpdated: palette === this._painted ? this._paintedStamp : 0};
        const inks: (readonly [Entity, Readonly<Ink>])[] = [], scrolls: Entity[] = [];
        this._inked.stream({read: {ink: Ink}}, {...filter, includeEntity: true, includeDisabled: true}).forEach(({entity, ink}) => void inks.push([entity, ink]));
        this._scrolls.stream({read: {scroll: UiScroll}}, {...filter, includeEntity: true, includeDisabled: true}).forEach(({entity}) => void scrolls.push(entity));
        for (const [entity, ink] of inks) this.paint(entity, ink, palette);
        for (const entity of scrolls) paintInto(this.entityManager.getComponent<UiScroll>(entity, UiScroll)!, {trackColor: palette.page, thumbColor: palette.line});
        this._painted = palette;
        this._paintedStamp = this.world.changeStamps.advance();
    }

    private paint(entity: Entity, ink: Readonly<Ink>, palette: Readonly<DocsPalette>): void {
        const {entityManager} = this;
        const text = entityManager.getComponent<UiText>(entity, UiText), field = entityManager.getComponent<UiTextField>(entity, UiTextField), box = entityManager.getComponent<UiBox>(entity, UiBox);
        const foreground = inkOf(palette, ink.text) ?? TextColor.DEFAULT;
        if (text !== undefined) paintInto(text, {foreground});
        if (field !== undefined) paintInto(field, {foreground, placeholderColor: palette.quiet, selectionBackground: palette.line, caretColor: palette.accent});
        if (box === undefined) return;
        const active = inkOf(palette, ink.activeFill) ?? TextColor.DEFAULT;
        paintInto(box, {background: inkOf(palette, ink.fill) ?? TextColor.DEFAULT, hoveredBackground: active, pressedBackground: active, focusedBackground: active});
    }
}
