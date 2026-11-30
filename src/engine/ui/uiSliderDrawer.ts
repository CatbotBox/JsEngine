import {EntityQuery} from "../core";
import type {WorldSource} from "../core/worldSource";
import {TextColor} from "../rendering/textColor";
import {codeUnitLength} from "./text/codePoints";
import {glyphColumnsOf} from "./text/textColumns";
import type {UiContentBox} from "./uiContentBox";
import type {UiContentDrawer} from "./uiContentDrawers";
import type {UiDrawList} from "./uiDrawList";
import {UiInteractable} from "./uiInteractable";
import {UiRect} from "./uiRect";
import {UiSlider} from "./uiSlider";
import {copySliderStyle, sameSliderStyle, UiSliderStyle} from "./uiSliderStyle";
import {sliderFillColor, sliderThumbColor, sliderThumbColumn, sliderTrackColor, sliderTrackColumns, UI_SLIDER_GLYPHS} from "./uiSliderTrack";
import {disabledLookColor, drawsDisabled} from "./uiStyleOverrides";
import {UiText} from "./uiText";
import {builtInUiTheme, UiTheme} from "./uiTheme";
import {NOT_IN_TREE} from "./uiTreeIndex";
import type {UiTreeIndex} from "./uiTreeIndex";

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
    private readonly _drawnTheme = new UiSliderStyle();
    private _drawnThemeSource: Readonly<UiTheme> | undefined;
    private _trackColumns = 0;

    public constructor(private readonly _source: WorldSource) {
        this._query = new EntityQuery(_source, [UiRect, UiSlider, UiText]);
    }

    public changedSince(stamp: number): boolean {
        const theme = this.theme();
        if (theme !== this._drawnThemeSource || !sameSliderStyle(theme.slider, this._drawnTheme)) return true;
        return this._query.stream({read: SLIDER_COMPONENTS, optional: OPTIONAL_COMPONENTS}, {filterLastUpdated: stamp, includeDisabled: INCLUDE_DISABLED}).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        const theme = this.theme();
        this._drawnThemeSource = theme;
        copySliderStyle(this._drawnTheme, theme.slider);
        const style = theme.slider;
        const trackColumns = sliderTrackColumns(style);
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
            this._fillColors[node] = sliderFillColor(slider, style, text.foreground);
            this._trackColors[node] = sliderTrackColor(slider, style, text.foreground);
            this._thumbColors[node] = sliderThumbColor(slider, style, text.foreground);
            this._disabled[node] = interactable?.disabled === true;
        });
    }

    public hasContent(node: number): boolean {
        return this._thumbs[node] !== undefined;
    }

    public emit(list: UiDrawList, node: number, stateBits: number, content: UiContentBox): void {
        const thumb = this._thumbs[node]!, top = content.top;
        const disabled = drawsDisabled(this._disabled[node], stateBits), disabledColor = this._drawnTheme.disabledColor;
        const trackColor = disabledLookColor(this._trackColors[node], disabledColor, disabled);
        const fillColor = disabledLookColor(this._fillColors[node], disabledColor, disabled);
        const thumbColor = disabledLookColor(this._thumbColors[node], disabledColor, disabled);
        let x = emitGlyphRun(list, content.left, top, trackColor, UI_SLIDER_GLYPHS.start, SINGLE_GLYPH);
        x = emitGlyphRun(list, x, top, fillColor, UI_SLIDER_GLYPHS.filled, thumb);
        x = emitGlyphRun(list, x, top, thumbColor, UI_SLIDER_GLYPHS.thumb, SINGLE_GLYPH);
        x = emitGlyphRun(list, x, top, trackColor, UI_SLIDER_GLYPHS.empty, this._trackColumns - thumb - SINGLE_GLYPH);
        emitGlyphRun(list, x, top, trackColor, UI_SLIDER_GLYPHS.end, SINGLE_GLYPH);
    }

    private theme(): Readonly<UiTheme> {
        return this._source.world.resources.tryGet(UiTheme) ?? builtInUiTheme();
    }
}
