import {EntityQuery} from "../../core";
import type {WorldSource} from "../../core/worldSource";
import {TextColor} from "../../rendering/textColor";
import {codeUnitLength} from "../text/codePoints";
import {glyphColumnsOf} from "../text/textColumns";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiContentDrawer} from "../node/uiContentDrawers";
import type {UiDrawList} from "../node/uiDrawList";
import {UiInteractable} from "../input/uiInteractable";
import {UiRect} from "../node/uiRect";
import {UiSlider} from "./uiSlider";
import {builtInUiSliderTheme, sliderThemeOf} from "./uiSliderTheme";
import {UiThemeWatch} from "../uiThemeWatch";
import type {UiSliderTheme} from "./uiSliderTheme";
import {sliderFillColor, sliderThumbColor, sliderThumbColumn, sliderTrackColor, sliderTrackColumns, UI_SLIDER_GLYPHS} from "./uiSliderTrack";
import {disabledLookColor, drawsDisabled} from "../node/uiStyleOverrides";
import {UiText} from "../node/uiText";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";

const INCLUDE_DISABLED = true;
const SINGLE_GLYPH = 1;

const SLIDER_COMPONENTS = {slider: UiSlider, text: UiText};
const OPTIONAL_COMPONENTS = {interactable: UiInteractable};

function emitGlyphRun(list: UiDrawList, left: number, top: number, color: TextColor, glyph: string, count: number): number {
    if (count <= 0) return left;
    list.beginText(left, top, color);
    let columns = 0;
    for (let repeat = 0; repeat < count; repeat++) {
        for (let i = 0; i < glyph.length;) {
            const codePoint = glyph.codePointAt(i)!;
            const glyphColumns = glyphColumnsOf(codePoint);
            list.addGlyph(codePoint, glyphColumns);
            columns += glyphColumns;
            i += codeUnitLength(codePoint);
        }
    }
    return left + columns;
}

export class UiSliderDrawer implements UiContentDrawer {
    private readonly _query: EntityQuery<[typeof UiRect, typeof UiSlider, typeof UiText]>;
    private readonly _thumbs: (number | undefined)[] = [];
    private readonly _fillColors: TextColor[] = [];
    private readonly _trackColors: TextColor[] = [];
    private readonly _thumbColors: TextColor[] = [];
    private readonly _disabled: boolean[] = [];
    private readonly _themeWatch = new UiThemeWatch(builtInUiSliderTheme());
    private _theme: Readonly<UiSliderTheme> = builtInUiSliderTheme();
    private _trackColumns = 0;

    public constructor(private readonly _source: WorldSource) {
        this._query = new EntityQuery(_source, [UiRect, UiSlider, UiText]);
    }

    public changedSince(stamp: number): boolean {
        if (this._themeWatch.differs(sliderThemeOf(this._source.world))) return true;
        return this._query.stream({read: SLIDER_COMPONENTS, optional: OPTIONAL_COMPONENTS}, {filterLastUpdated: stamp, includeDisabled: INCLUDE_DISABLED}).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        const theme = sliderThemeOf(this._source.world);
        this._themeWatch.record(theme);
        this._theme = theme;
        const trackColumns = sliderTrackColumns(theme);
        this._trackColumns = trackColumns;
        const count = index.count;
        this._thumbs.length = count;
        this._thumbs.fill(undefined);
        for (const colors of [this._fillColors, this._trackColors, this._thumbColors]) {
            colors.length = count;
            colors.fill(TextColor.DEFAULT);
        }
        this._disabled.length = count;
        this._disabled.fill(false);
        this._query.stream({read: SLIDER_COMPONENTS, optional: OPTIONAL_COMPONENTS}, {includeEntity: true}).consume(({entity, slider, text, interactable}) => {
            const node = index.indexOf(entity);
            if (node === NOT_IN_TREE) return;
            this._thumbs[node] = sliderThumbColumn(slider, trackColumns);
            this._fillColors[node] = sliderFillColor(slider, theme, text.foreground);
            this._trackColors[node] = sliderTrackColor(slider, theme, text.foreground);
            this._thumbColors[node] = sliderThumbColor(slider, theme, text.foreground);
            this._disabled[node] = interactable?.disabled === true;
        });
    }

    public hasContent(node: number): boolean {
        return this._thumbs[node] !== undefined;
    }

    public emit(list: UiDrawList, node: number, stateBits: number, content: UiContentBox): void {
        const thumb = this._thumbs[node]!, top = content.top;
        const disabled = drawsDisabled(this._disabled[node], stateBits), disabledColor = this._theme.disabledColor;
        const trackColor = disabledLookColor(this._trackColors[node], disabledColor, disabled);
        const fillColor = disabledLookColor(this._fillColors[node], disabledColor, disabled);
        const thumbColor = disabledLookColor(this._thumbColors[node], disabledColor, disabled);
        let x = emitGlyphRun(list, content.left, top, trackColor, UI_SLIDER_GLYPHS.start, SINGLE_GLYPH);
        x = emitGlyphRun(list, x, top, fillColor, UI_SLIDER_GLYPHS.filled, thumb);
        x = emitGlyphRun(list, x, top, thumbColor, UI_SLIDER_GLYPHS.thumb, SINGLE_GLYPH);
        x = emitGlyphRun(list, x, top, trackColor, UI_SLIDER_GLYPHS.empty, this._trackColumns - thumb - SINGLE_GLYPH);
        emitGlyphRun(list, x, top, trackColor, UI_SLIDER_GLYPHS.end, SINGLE_GLYPH);
    }
}
