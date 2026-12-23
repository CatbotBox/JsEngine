import {EntityQuery} from "../../core";
import type {WorldSource} from "../../core/worldSource";
import {PACKED_RGB_MASK} from "../../rendering/packedRgb";
import {TextColor} from "../../rendering/textColor";
import type {Rgb} from "../../scene/fieldTypeAliases";
import {UiColorField} from "./uiColorField";
import {colorHexLeftColumns, colorSwatchColumns} from "./uiColorFieldColumns";
import type {UiColorFieldTheme} from "./uiColorFieldTheme";
import {UiThemeWatch} from "../uiThemeWatch";
import {builtInUiColorFieldTheme, colorFieldThemeOf} from "./uiColorFieldTheme";
import {hexColorText} from "./uiColorValue";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiContentDrawer} from "../node/uiContentDrawers";
import type {UiDrawList} from "../node/uiDrawList";
import {emitGlyphRun, emitProseRun} from "./uiGlyphRun";
import {UiInteractable} from "../input/uiInteractable";
import {UiRect} from "../node/uiRect";
import {MIXED_VALUE_TEXT} from "../node/uiState";
import {disabledLookColor, drawsDisabled} from "../node/uiStyleOverrides";
import {UiText} from "../node/uiText";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";

const INCLUDE_DISABLED = true;
const SWATCH_ROWS = 1;
const NO_SWATCH_COLUMNS = 0;
const HALVING_SHIFT = 1;
const DIMMED_CHANNELS_MASK = 0x7F7F7F;
const MIXED_SWATCH_GLYPH = "▒";
const FIELD_COMPONENTS = {field: UiColorField, text: UiText};
const OPTIONAL_COMPONENTS = {interactable: UiInteractable};

function dimmedRgb(rgb: Rgb): Rgb {
    return (rgb >> HALVING_SHIFT) & DIMMED_CHANNELS_MASK;
}

export class UiColorFieldDrawer implements UiContentDrawer {
    private readonly _query: EntityQuery<[typeof UiRect, typeof UiColorField, typeof UiText]>;
    private readonly _themeWatch = new UiThemeWatch(builtInUiColorFieldTheme());
    private readonly _drawn: boolean[] = [];
    private readonly _values: Rgb[] = [];
    private readonly _foregrounds: TextColor[] = [];
    private readonly _disabled: boolean[] = [];
    private readonly _mixed: boolean[] = [];
    private _theme: Readonly<UiColorFieldTheme> = builtInUiColorFieldTheme();

    public constructor(private readonly _source: WorldSource) {
        this._query = new EntityQuery(_source, [UiRect, UiColorField, UiText]);
    }

    public changedSince(stamp: number): boolean {
        if (this._themeWatch.differs(colorFieldThemeOf(this._source.world))) return true;
        return this._query.stream({read: FIELD_COMPONENTS, optional: OPTIONAL_COMPONENTS}, {filterLastUpdated: stamp, includeDisabled: INCLUDE_DISABLED}).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        const theme = colorFieldThemeOf(this._source.world);
        this._themeWatch.record(theme);
        this._theme = theme;
        const count = index.count;
        this._drawn.length = count;
        this._drawn.fill(false);
        this._values.length = count;
        this._foregrounds.length = count;
        this._disabled.length = count;
        this._mixed.length = count;
        this._query.stream({read: FIELD_COMPONENTS, optional: OPTIONAL_COMPONENTS}, {includeEntity: true}).consume(({entity, field, text, interactable}) => {
            const node = index.indexOf(entity);
            if (node === NOT_IN_TREE) return;
            this._drawn[node] = true;
            this._values[node] = field.value & PACKED_RGB_MASK;
            this._foregrounds[node] = text.foreground;
            this._disabled[node] = interactable?.disabled === true;
            this._mixed[node] = field.mixed;
        });
    }

    public hasContent(node: number): boolean {
        return this._drawn[node] === true;
    }

    public emit(list: UiDrawList, node: number, stateBits: number, content: UiContentBox): void {
        const theme = this._theme;
        const disabled = drawsDisabled(this._disabled[node], stateBits);
        const value = this._values[node], mixed = this._mixed[node];
        const foreground = disabledLookColor(this._foregrounds[node], theme.disabledForeground, disabled);
        const swatchColumns = colorSwatchColumns(theme);
        if (mixed) emitGlyphRun(list, content.left, content.top, foreground, MIXED_SWATCH_GLYPH.repeat(swatchColumns));
        else if (swatchColumns > NO_SWATCH_COLUMNS) list.fillRect(content.left, content.top, swatchColumns, SWATCH_ROWS, TextColor.packedRgb(disabled ? dimmedRgb(value) : value));
        if (theme.showsHex) emitProseRun(list, content.left + colorHexLeftColumns(theme), content.top, foreground, mixed ? MIXED_VALUE_TEXT : hexColorText(value));
    }
}
