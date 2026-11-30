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
import {disabledLookColor, drawsDisabled} from "./uiStyleOverrides";
import {UiText} from "./uiText";
import {builtInUiTheme, UiTheme} from "./uiTheme";
import {UiToggle} from "./uiToggle";
import {resolvedToggleLook, toggleIndicatorColor, toggleIndicatorText} from "./uiToggleIndicator";
import {copyToggleStyle, sameToggleStyle, UiToggleStyle} from "./uiToggleStyle";
import {NOT_IN_TREE} from "./uiTreeIndex";
import type {UiTreeIndex} from "./uiTreeIndex";

const INCLUDE_DISABLED = true;

const TOGGLE_COMPONENTS = {toggle: UiToggle, text: UiText};
const OPTIONAL_COMPONENTS = {interactable: UiInteractable};

export class UiToggleDrawer implements UiContentDrawer {
    private readonly _query: EntityQuery<[typeof UiRect, typeof UiToggle, typeof UiText]>;
    private readonly _indicators: (string | undefined)[] = [];
    private readonly _colors: TextColor[] = [];
    private readonly _disabled: boolean[] = [];
    private readonly _drawnTheme = new UiToggleStyle();
    private _drawnThemeSource: Readonly<UiTheme> | undefined;

    public constructor(private readonly _source: WorldSource) {
        this._query = new EntityQuery(_source, [UiRect, UiToggle, UiText]);
    }

    public changedSince(stamp: number): boolean {
        const theme = this.theme();
        if (theme !== this._drawnThemeSource || !sameToggleStyle(theme.toggle, this._drawnTheme)) return true;
        return this._query.stream({read: TOGGLE_COMPONENTS, optional: OPTIONAL_COMPONENTS}, {filterLastUpdated: stamp, includeDisabled: INCLUDE_DISABLED}).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        const theme = this.theme();
        this._drawnThemeSource = theme;
        copyToggleStyle(this._drawnTheme, theme.toggle);
        const style = theme.toggle;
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
            this._indicators[node] = toggleIndicatorText(resolvedToggleLook(toggle, style), toggle.on);
            this._colors[node] = toggleIndicatorColor(toggle, style, text.foreground);
            this._disabled[node] = interactable?.disabled === true;
        });
    }

    public hasContent(node: number): boolean {
        return this._indicators[node] !== undefined;
    }

    public emit(list: UiDrawList, node: number, stateBits: number, content: UiContentBox): void {
        const indicator = this._indicators[node]!;
        const disabled = drawsDisabled(this._disabled[node], stateBits);
        list.beginText(content.left, content.top, disabledLookColor(this._colors[node], this._drawnTheme.disabledColor, disabled));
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
