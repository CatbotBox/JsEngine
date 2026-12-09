import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {formatHudLines, formatHudText, UiBox, UiText} from "@jsengine/engine/ui";
import type {HudValues, UiBorderStyle} from "@jsengine/engine/ui";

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

const NO_SECOND_KEY = 0;
const LINE_SEPARATOR = "\n";

export class TextMemo {
    private _key = NO_KEY;
    private _secondKey = NO_SECOND_KEY;
    private _text = NO_TEXT;

    public get text(): string {
        return this._text;
    }

    public isStale(key: number, secondKey: number = NO_SECOND_KEY): boolean {
        return key !== this._key || secondKey !== this._secondKey;
    }

    public remember(key: number, text: string, secondKey: number = NO_SECOND_KEY): string {
        this._key = key;
        this._secondKey = secondKey;
        this._text = text;
        return text;
    }

    public forget(): void {
        this._key = NO_KEY;
        this._secondKey = NO_SECOND_KEY;
        this._text = NO_TEXT;
    }
}

export class HudTextMemo {
    private _template: string | readonly string[] | undefined;
    private _values: HudValues | undefined;
    private _text = NO_TEXT;

    public formatted(format: string, values: HudValues): string {
        if (format !== this._template || values !== this._values) this.remember(format, values, formatHudText(format, values));
        return this._text;
    }

    public formattedLines(lines: readonly string[], values: HudValues): string {
        if (lines !== this._template || values !== this._values) this.remember(lines, values, formatHudLines(lines, values).join(LINE_SEPARATOR));
        return this._text;
    }

    private remember(template: string | readonly string[], values: HudValues, text: string): void {
        this._template = template;
        this._values = values;
        this._text = text;
    }
}
