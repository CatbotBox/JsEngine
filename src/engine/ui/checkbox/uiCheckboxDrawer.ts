import {EntityQuery} from "../../core";
import type {WorldSource} from "../../core/worldSource";
import {TextColor} from "../../rendering/textColor";
import {UiToggle} from "../controls/uiToggle";
import {resolvedToggleLook, UI_TOGGLE_INDICATORS} from "../controls/uiToggleIndicator";
import {builtInUiToggleTheme, toggleThemeOf} from "../controls/uiToggleTheme";
import type {UiToggleLook, UiToggleTheme} from "../controls/uiToggleTheme";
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
import {builtInUiCheckboxTheme, checkboxThemeOf} from "./uiCheckboxTheme";
import {UiThemeWatch} from "../uiThemeWatch";
import type {UiCheckboxTheme} from "./uiCheckboxTheme";
import {UiCheckboxPainter} from "./uiCheckboxPainter";
import {UiSwitchPainter} from "./uiSwitchPainter";

const INCLUDE_DISABLED = true;
const CHECKBOX_LOOK = "checkbox";
const INDICATOR_ROWS = 1;
const TOGGLE_COMPONENTS = {read: {toggle: UiToggle, text: UiText}, optional: {interactable: UiInteractable}};

export class UiCheckboxDrawer implements UiContentDrawer {
    private readonly _query: EntityQuery<[typeof UiRect, typeof UiToggle, typeof UiText]>;
    private readonly _toggleThemeWatch = new UiThemeWatch(builtInUiToggleTheme());
    private readonly _checkboxThemeWatch = new UiThemeWatch(builtInUiCheckboxTheme());
    private readonly _looks: (UiToggleLook | undefined)[] = [];
    private readonly _marks: UiCheckboxMark[] = [];
    private readonly _colors: TextColor[] = [];
    private readonly _disabled: boolean[] = [];
    private readonly _checkboxPainters: UiCheckboxPainter[] = [];
    private readonly _switchPainters: UiSwitchPainter[] = [];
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
            this._looks[node] = resolvedToggleLook(toggle, toggleTheme);
            this._marks[node] = markOf(toggle);
            this._colors[node] = boxColorOf(toggle, toggleTheme, text.foreground);
            this._disabled[node] = interactable?.disabled === true;
        });
    }

    public hasContent(node: number): boolean {
        return this._looks[node] !== undefined;
    }

    public emit(list: UiDrawList, node: number, stateBits: number, content: UiContentBox): void {
        const color = disabledLookColor(this._colors[node], this._toggleTheme.disabledColor, drawsDisabled(this._disabled[node], stateBits));
        const look = this._looks[node]!, mark = this._marks[node], theme = this._checkboxTheme;
        const widthUnits = lineWidthUnits(UI_TOGGLE_INDICATORS[look].off, COLUMN_METRICS);
        const painter = look === CHECKBOX_LOOK ? this.checkboxPainterAt(node).configure(mark, color, theme) : this.switchPainterAt(node).configure(mark, color, theme);
        list.paint(content.left, content.top, widthUnits, INDICATOR_ROWS, painter);
    }

    private checkboxPainterAt(node: number): UiCheckboxPainter {
        while (this._checkboxPainters.length <= node) this._checkboxPainters.push(new UiCheckboxPainter());
        return this._checkboxPainters[node];
    }

    private switchPainterAt(node: number): UiSwitchPainter {
        while (this._switchPainters.length <= node) this._switchPainters.push(new UiSwitchPainter());
        return this._switchPainters[node];
    }
}
