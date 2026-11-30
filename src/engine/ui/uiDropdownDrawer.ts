import {EntityQuery} from "../core";
import type {WorldSource} from "../core/worldSource";
import {TextColor} from "../rendering/textColor";
import {codeUnitLength} from "./text/codePoints";
import {glyphColumnsOf, lineColumns} from "./text/textColumns";
import type {UiContentBox} from "./uiContentBox";
import type {UiContentDrawer} from "./uiContentDrawers";
import {UiDropdown} from "./uiDropdown";
import {dropdownIndicatorColor} from "./uiDropdownIndicator";
import {copyDropdownStyle, sameDropdownStyle, UiDropdownStyle} from "./uiDropdownStyle";
import type {UiDrawList} from "./uiDrawList";
import {UiInteractable} from "./uiInteractable";
import {UiRect} from "./uiRect";
import {disabledLookColor, drawsDisabled} from "./uiStyleOverrides";
import {UiText} from "./uiText";
import {builtInUiTheme, UiTheme} from "./uiTheme";
import {NOT_IN_TREE} from "./uiTreeIndex";
import type {UiTreeIndex} from "./uiTreeIndex";

const INCLUDE_DISABLED = true;
const NO_INDICATOR_COLUMNS = 0;

const DROPDOWN_COMPONENTS = {dropdown: UiDropdown, text: UiText};
const OPTIONAL_COMPONENTS = {interactable: UiInteractable};

export class UiDropdownDrawer implements UiContentDrawer {
    private readonly _query: EntityQuery<[typeof UiRect, typeof UiDropdown, typeof UiText]>;
    private readonly _drawn: boolean[] = [];
    private readonly _colors: TextColor[] = [];
    private readonly _disabled: boolean[] = [];
    private readonly _drawnTheme = new UiDropdownStyle();
    private _drawnThemeSource: Readonly<UiTheme> | undefined;
    private _indicator = "";
    private _indicatorColumns = NO_INDICATOR_COLUMNS;

    public constructor(private readonly _source: WorldSource) {
        this._query = new EntityQuery(_source, [UiRect, UiDropdown, UiText]);
    }

    public changedSince(stamp: number): boolean {
        const theme = this.theme();
        if (theme !== this._drawnThemeSource || !sameDropdownStyle(theme.dropdown, this._drawnTheme)) return true;
        return this._query.stream({read: DROPDOWN_COMPONENTS, optional: OPTIONAL_COMPONENTS}, {filterLastUpdated: stamp, includeDisabled: INCLUDE_DISABLED}).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        const theme = this.theme();
        this._drawnThemeSource = theme;
        copyDropdownStyle(this._drawnTheme, theme.dropdown);
        const style = theme.dropdown;
        this._indicator = style.indicator;
        this._indicatorColumns = lineColumns(style.indicator);
        const count = index.count;
        this._drawn.length = count;
        this._drawn.fill(false);
        this._colors.length = count;
        this._colors.fill(TextColor.DEFAULT);
        this._disabled.length = count;
        this._disabled.fill(false);
        this._query.stream({read: DROPDOWN_COMPONENTS, optional: OPTIONAL_COMPONENTS}, {includeEntity: true}).consume(({entity, dropdown, text, interactable}) => {
            const node = index.indexOf(entity);
            if (node === NOT_IN_TREE) return;
            this._drawn[node] = true;
            this._colors[node] = dropdownIndicatorColor(dropdown, style, text.foreground);
            this._disabled[node] = interactable?.disabled === true;
        });
    }

    public hasContent(node: number): boolean {
        return this._drawn[node] === true && this._indicatorColumns > NO_INDICATOR_COLUMNS;
    }

    public emit(list: UiDrawList, node: number, stateBits: number, content: UiContentBox): void {
        const indicator = this._indicator;
        const color = disabledLookColor(this._colors[node], this._drawnTheme.disabledColor, drawsDisabled(this._disabled[node], stateBits));
        list.beginText(content.left + content.width - this._indicatorColumns, content.top, color);
        for (let i = 0; i < indicator.length;) {
            const codePoint = indicator.codePointAt(i)!;
            list.addGlyph(codePoint, glyphColumnsOf(codePoint));
            i += codeUnitLength(codePoint);
        }
    }

    private theme(): Readonly<UiTheme> {
        return this._source.world.resources.tryGet(UiTheme) ?? builtInUiTheme();
    }
}
