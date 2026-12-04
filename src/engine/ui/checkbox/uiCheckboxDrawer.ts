import {EntityQuery} from "../../core";
import type {WorldSource} from "../../core/worldSource";
import {TextColor} from "../../rendering/textColor";
import {UiToggle} from "../controls/uiToggle";
import {resolvedToggleLook, toggleIndicatorColor, toggleIndicatorText, UI_TOGGLE_INDICATORS} from "../controls/uiToggleIndicator";
import {builtInUiToggleTheme, toggleThemeOf, UiToggleThemeWatch} from "../controls/uiToggleTheme";
import type {UiToggleLook, UiToggleTheme} from "../controls/uiToggleTheme";
import {emitGlyphRun} from "../fields/uiGlyphRun";
import {UiInteractable} from "../input/uiInteractable";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiContentDrawer} from "../node/uiContentDrawers";
import type {UiDrawList} from "../node/uiDrawList";
import {UiRect} from "../node/uiRect";
import {disabledLookColor, drawsDisabled} from "../node/uiStyleOverrides";
import {UiText} from "../node/uiText";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";
import {lineWidthUnits} from "../text/textColumns";
import {COLUMN_METRICS} from "../text/textMetrics";
import type {UiCheckboxMark} from "./checkboxShapes";
import {boxColorOf, markOf} from "./checkboxLook";
import {builtInUiCheckboxTheme, checkboxThemeOf, UiCheckboxThemeWatch} from "./uiCheckboxTheme";
import type {UiCheckboxTheme} from "./uiCheckboxTheme";
import {UiCheckboxPainter} from "./uiCheckboxPainter";

const INCLUDE_DISABLED = true;
const CHECKBOX_LOOK = "checkbox";
const INDICATOR_ROWS = 1;
const TOGGLE_COMPONENTS = {read: {toggle: UiToggle, text: UiText}, optional: {interactable: UiInteractable}};

export class UiCheckboxDrawer implements UiContentDrawer {
    private readonly _query: EntityQuery<[typeof UiRect, typeof UiToggle, typeof UiText]>;
    private readonly _toggleThemeWatch = new UiToggleThemeWatch();
    private readonly _checkboxThemeWatch = new UiCheckboxThemeWatch();
    private readonly _looks: (UiToggleLook | undefined)[] = [];
    private readonly _marks: UiCheckboxMark[] = [];
    private readonly _indicators: string[] = [];
    private readonly _colors: TextColor[] = [];
    private readonly _disabled: boolean[] = [];
    private readonly _painters: UiCheckboxPainter[] = [];
    private _toggleTheme: Readonly<UiToggleTheme> = builtInUiToggleTheme();
    private _checkboxTheme: Readonly<UiCheckboxTheme> = builtInUiCheckboxTheme();

    public constructor(private readonly _source: WorldSource) {
        this._query = new EntityQuery(_source, [UiRect, UiToggle, UiText]);
    }

    public changedSince(stamp: number): boolean {
        const world = this._source.world;
        if (this._toggleThemeWatch.differs(toggleThemeOf(world)) || this._checkboxThemeWatch.differs(checkboxThemeOf(world))) return true;
        return this._query.stream(TOGGLE_COMPONENTS, {filterLastUpdated: stamp, includeDisabled: INCLUDE_DISABLED}).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        const world = this._source.world, toggleTheme = this._toggleTheme = toggleThemeOf(world);
        this._checkboxTheme = checkboxThemeOf(world);
        this._toggleThemeWatch.record(toggleTheme);
        this._checkboxThemeWatch.record(this._checkboxTheme);
        this._looks.length = index.count;
        this._looks.fill(undefined);
        this._query.stream(TOGGLE_COMPONENTS, {includeEntity: true}).consume(({entity, toggle, text, interactable}) => {
            const node = index.indexOf(entity);
            if (node === NOT_IN_TREE) return;
            const look = this._looks[node] = resolvedToggleLook(toggle, toggleTheme);
            this._marks[node] = markOf(toggle);
            this._indicators[node] = toggleIndicatorText(look, toggle.on, toggle.mixed);
            this._colors[node] = look === CHECKBOX_LOOK ? boxColorOf(toggle, toggleTheme, text.foreground) : toggleIndicatorColor(toggle, toggleTheme, text.foreground);
            this._disabled[node] = interactable?.disabled === true;
        });
    }

    public hasContent(node: number): boolean {
        return this._looks[node] !== undefined;
    }

    public emit(list: UiDrawList, node: number, stateBits: number, content: UiContentBox): void {
        const color = disabledLookColor(this._colors[node], this._toggleTheme.disabledColor, drawsDisabled(this._disabled[node], stateBits));
        if (this._looks[node] !== CHECKBOX_LOOK) {
            emitGlyphRun(list, content.left, content.top, color, this._indicators[node]);
            return;
        }
        const widthUnits = lineWidthUnits(UI_TOGGLE_INDICATORS.checkbox.off, COLUMN_METRICS);
        list.paint(content.left, content.top, widthUnits, INDICATOR_ROWS, this.painterAt(node).configure(this._marks[node], color, this._checkboxTheme));
    }

    private painterAt(node: number): UiCheckboxPainter {
        while (this._painters.length <= node) this._painters.push(new UiCheckboxPainter());
        return this._painters[node];
    }
}
