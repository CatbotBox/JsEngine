import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {Color, TextColor} from "@jsengine/engine/rendering";
import {UiBox, writeUiText} from "@jsengine/engine/ui";
import {fineArtOf} from "../art/tanksArt";
import type {PlateStyle} from "../art/plateArt";
import {UiPlates} from "../ui/skin/uiPlates";
import type {UiBorderStyle} from "@jsengine/engine/ui";

const NO_TEXT = "";
const PLATED_BORDER = "none";
const PLAIN_ACCENT_RGB = Color.hex("#59646f");

export function showUiText(world: World, entity: Entity, text: string, rgb: Color): void {
    writeUiText(world, entity, text, TextColor.packedRgb(rgb));
}

export function styleUiBox(world: World, entity: Entity, background: TextColor, border: UiBorderStyle, borderColor: TextColor): void {
    if (entity === NULL_ENTITY) return;
    const box = world.entityManager.getComponent<UiBox>(entity, UiBox);
    if (box === undefined) return;
    if (box.background !== background) box.background = background;
    if (box.border !== border) box.border = border;
    if (box.borderColor !== borderColor) box.borderColor = borderColor;
}

export function plateUiBox(world: World, entity: Entity, style: PlateStyle, background: TextColor, border: UiBorderStyle, borderColor: TextColor): void {
    const shown = !TextColor.isDefault(background);
    if (entity === NULL_ENTITY || fineArtOf(world) === undefined) return styleUiBox(world, entity, background, border, borderColor);
    world.resources.getOrCreate(UiPlates).ask(entity, style, TextColor.isDefault(borderColor) ? PLAIN_ACCENT_RGB : TextColor.rgbOf(borderColor), shown);
    styleUiBox(world, entity, TextColor.DEFAULT, PLATED_BORDER, TextColor.DEFAULT);
}

export function plateUiText(world: World, entity: Entity, style: PlateStyle, text: string, accentRgb: Color): void {
    if (entity !== NULL_ENTITY && fineArtOf(world) !== undefined) world.resources.getOrCreate(UiPlates).ask(entity, style, accentRgb, text !== NO_TEXT);
}

const NO_KEY = Number.NaN;

const NO_SECOND_KEY = 0;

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
