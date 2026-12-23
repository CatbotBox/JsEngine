import {EntityQuery} from "../../core";
import type {WorldSource} from "../../core/worldSource";
import {TextColor} from "../../rendering/textColor";
import {codeUnitLength} from "../text/codePoints";
import {glyphColumnsOf, lineWidthUnits} from "../text/textColumns";
import {COLUMN_METRICS} from "../text/textMetrics";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiContentDrawer} from "../node/uiContentDrawers";
import {UiDropdown} from "./uiDropdown";
import {dropdownIndicatorColor} from "./uiDropdownIndicator";
import {builtInUiDropdownTheme, dropdownThemeOf} from "./uiDropdownTheme";
import {UiThemeWatch} from "../uiThemeWatch";
import type {UiDropdownTheme} from "./uiDropdownTheme";
import type {UiDrawList} from "../node/uiDrawList";
import {UiInteractable} from "../input/uiInteractable";
import {UiRect} from "../node/uiRect";
import {disabledLookColor, drawsDisabled} from "../node/uiStyleOverrides";
import {UiText} from "../node/uiText";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";

const INCLUDE_DISABLED = true;
const NO_INDICATOR_COLUMNS = 0;

const DROPDOWN_COMPONENTS = {dropdown: UiDropdown, text: UiText};
const OPTIONAL_COMPONENTS = {interactable: UiInteractable};

export class UiDropdownDrawer implements UiContentDrawer {
    private readonly _query: EntityQuery<[typeof UiRect, typeof UiDropdown, typeof UiText]>;
    private readonly _drawn: boolean[] = [];
    private readonly _colors: TextColor[] = [];
    private readonly _disabled: boolean[] = [];
    private readonly _themeWatch = new UiThemeWatch(builtInUiDropdownTheme());
    private _theme: Readonly<UiDropdownTheme> = builtInUiDropdownTheme();
    private _indicator = "";
    private _indicatorColumns = NO_INDICATOR_COLUMNS;

    public constructor(private readonly _source: WorldSource) {
        this._query = new EntityQuery(_source, [UiRect, UiDropdown, UiText]);
    }

    public changedSince(stamp: number): boolean {
        if (this._themeWatch.differs(dropdownThemeOf(this._source.world))) return true;
        return this._query.stream({read: DROPDOWN_COMPONENTS, optional: OPTIONAL_COMPONENTS}, {filterLastUpdated: stamp, includeDisabled: INCLUDE_DISABLED}).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        const theme = dropdownThemeOf(this._source.world);
        this._themeWatch.record(theme);
        this._theme = theme;
        this._indicator = theme.indicator;
        this._indicatorColumns = lineWidthUnits(theme.indicator, COLUMN_METRICS);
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
            this._colors[node] = dropdownIndicatorColor(dropdown, theme, text.foreground);
            this._disabled[node] = interactable?.disabled === true;
        });
    }

    public hasContent(node: number): boolean {
        return this._drawn[node] === true && this._indicatorColumns > NO_INDICATOR_COLUMNS;
    }

    public emit(list: UiDrawList, node: number, stateBits: number, content: UiContentBox): void {
        const indicator = this._indicator;
        const color = disabledLookColor(this._colors[node], this._theme.disabledColor, drawsDisabled(this._disabled[node], stateBits));
        list.beginText(content.left + content.width - this._indicatorColumns, content.top, color);
        for (let i = 0; i < indicator.length;) {
            const codePoint = indicator.codePointAt(i)!;
            list.addGlyph(codePoint, glyphColumnsOf(codePoint));
            i += codeUnitLength(codePoint);
        }
    }
}
