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
import {disabledLookColor, drawsDisabled} from "../node/uiStyleOverrides";
import {UiText} from "../node/uiText";
import {UiToggle} from "./uiToggle";
import {resolvedToggleLook, toggleIndicatorColor, toggleIndicatorText} from "./uiToggleIndicator";
import {builtInUiToggleTheme, toggleThemeOf} from "./uiToggleTheme";
import {UiThemeWatch} from "../uiThemeWatch";
import type {UiToggleTheme} from "./uiToggleTheme";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";

const INCLUDE_DISABLED = true;

const TOGGLE_COMPONENTS = {toggle: UiToggle, text: UiText};
const OPTIONAL_COMPONENTS = {interactable: UiInteractable};

export class UiToggleDrawer implements UiContentDrawer {
    private readonly _query: EntityQuery<[typeof UiRect, typeof UiToggle, typeof UiText]>;
    private readonly _indicators: (string | undefined)[] = [];
    private readonly _colors: TextColor[] = [];
    private readonly _disabled: boolean[] = [];
    private readonly _themeWatch = new UiThemeWatch(builtInUiToggleTheme());
    private _theme: Readonly<UiToggleTheme> = builtInUiToggleTheme();

    public constructor(private readonly _source: WorldSource) {
        this._query = new EntityQuery(_source, [UiRect, UiToggle, UiText]);
    }

    public changedSince(stamp: number): boolean {
        if (this._themeWatch.differs(toggleThemeOf(this._source.world))) return true;
        return this._query.stream({read: TOGGLE_COMPONENTS, optional: OPTIONAL_COMPONENTS}, {filterLastUpdated: stamp, includeDisabled: INCLUDE_DISABLED}).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        const theme = toggleThemeOf(this._source.world);
        this._themeWatch.record(theme);
        this._theme = theme;
        const count = index.count;
        this._indicators.length = count;
        this._indicators.fill(undefined);
        this._colors.length = count;
        this._colors.fill(TextColor.DEFAULT);
        this._disabled.length = count;
        this._disabled.fill(false);
        this._query.stream({read: TOGGLE_COMPONENTS, optional: OPTIONAL_COMPONENTS}, {includeEntity: true}).consume(({entity, toggle, text, interactable}) => {
            const node = index.indexOf(entity);
            if (node === NOT_IN_TREE) return;
            this._indicators[node] = toggleIndicatorText(resolvedToggleLook(toggle, theme), toggle.on, toggle.mixed);
            this._colors[node] = toggleIndicatorColor(toggle, theme, text.foreground);
            this._disabled[node] = interactable?.disabled === true;
        });
    }

    public hasContent(node: number): boolean {
        return this._indicators[node] !== undefined;
    }

    public emit(list: UiDrawList, node: number, stateBits: number, content: UiContentBox): void {
        const indicator = this._indicators[node]!;
        const disabled = drawsDisabled(this._disabled[node], stateBits);
        list.beginText(content.left, content.top, disabledLookColor(this._colors[node], this._theme.disabledColor, disabled));
        for (let i = 0; i < indicator.length;) {
            const codePoint = indicator.codePointAt(i)!;
            list.addGlyph(codePoint, glyphColumnsOf(codePoint));
            i += codeUnitLength(codePoint);
        }
    }
}
