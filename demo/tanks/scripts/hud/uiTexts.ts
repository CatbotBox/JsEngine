import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {UiBox, UiText} from "@jsengine/engine/ui";
import type {UiBorderStyle} from "@jsengine/engine/ui";

export function showUiText(world: World, entity: Entity, text: string, rgb: number): void {
    if (entity === NULL_ENTITY) return;
    const label = world.entityManager.getComponent<UiText>(entity, UiText);
    if (label === undefined) return;
    const foreground = TextColor.packedRgb(rgb);
    if (label.text !== text) label.text = text;
    if (label.foreground !== foreground) label.foreground = foreground;
}

export function styleUiBox(world: World, entity: Entity, background: TextColor, border: UiBorderStyle, borderColor: TextColor): void {
    if (entity === NULL_ENTITY) return;
    const box = world.entityManager.getComponent<UiBox>(entity, UiBox);
    if (box === undefined) return;
    if (box.background !== background) box.background = background;
    if (box.border !== border) box.border = border;
    if (box.borderColor !== borderColor) box.borderColor = borderColor;
}

const NO_KEY = Number.NaN;
const NO_TEXT = "";

export class TextMemo {
    private _key = NO_KEY;
    private _text = NO_TEXT;

    public get text(): string {
        return this._text;
    }

    public isStale(key: number): boolean {
        return key !== this._key;
    }

    public remember(key: number, text: string): string {
        this._key = key;
        this._text = text;
        return text;
    }
}
