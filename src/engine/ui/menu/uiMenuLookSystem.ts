import {System} from "../../core";
import type {Entity} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {TextColor} from "../../rendering/textColor";
import {UiBox} from "../node/uiBox";
import {UiLayout} from "../node/uiLayout";
import {UiSize} from "../node/uiSize";
import {UiMenu} from "./uiMenu";
import {UiMenuBarState} from "./uiMenuBarState";
import {UiMenuBarTitle} from "./uiMenuBarTitle";
import {menuCheckColumns, menuTrailingUnitsByRow} from "./uiMenuColumns";
import {applyMenuBox, applyMenuMinWidth, syncMenuRowParts, syncMenuTitleSpacing} from "./uiMenuPopup";
import {menuThemeOf} from "./uiMenuTheme";
import {UiThemeWatch} from "../uiThemeWatch";
import {UiMenuState} from "./uiMenuState";
import {builtInUiMenuTheme} from "./uiMenuTheme";
import type {UiMenuTheme} from "./uiMenuTheme";
import {UiState} from "../node/uiState";
import {UiText} from "../node/uiText";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {UiTextMetricsWatch} from "../text/textMetricsWatch";
import type {SystemCtor} from "../../core/system";

const INCLUDE_DISABLED = true;

export class UiMenuLookSystem extends System {
    private readonly _menus = this.createEntityQuery([UiMenu, UiMenuState]);
    private readonly _bars = this.createEntityQuery([UiMenuBarState]);
    private readonly _titles = this.createEntityQuery([UiMenuBarTitle, UiState]);
    private readonly _themeWatch = new UiThemeWatch(builtInUiMenuTheme());
    private readonly _metricsWatch = new UiTextMetricsWatch();
    private readonly _changed = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0, structuralFilter: "additions" as const};
    private readonly _changedWithEntity = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0, structuralFilter: "additions" as const};
    private readonly _every = {includeDisabled: INCLUDE_DISABLED};
    private readonly _everyWithEntity = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override derivesOnlyPresentation(): boolean {
        return true;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._menus);
        this.requireAnyForUpdate(this._titles);
    }

    onUpdate() {
        const theme = menuThemeOf(this.world);
        const themeChanged = this._themeWatch.changed(theme);
        const metricsChanged = this._metricsWatch.changed(uiTextMetricsOf(this.world));
        const stamp = this.lastUpdateStamp;
        this._changed.filterLastUpdated = stamp;
        this._changedWithEntity.filterLastUpdated = stamp;
        this._menus.stream({read: {menu: UiMenu, state: UiMenuState}}, themeChanged || metricsChanged ? this._everyWithEntity : this._changedWithEntity)
            .consume(({entity, menu, state}) => this.paintMenu(entity, menu, state, theme));
        this._bars.stream({read: {state: UiMenuBarState}}, themeChanged ? this._every : this._changed).consume(({state}) => {
            for (let i = 0; i < state.titles.length; i++) this.paintTitle(state.titles[i], theme);
        });
        this._titles.stream({read: {title: UiMenuBarTitle, state: UiState}}, themeChanged ? this._everyWithEntity : this._changedWithEntity)
            .consume(({entity}) => this.paintTitle(entity, theme));
    }

    private paintMenu(entity: Entity, menu: Readonly<UiMenu>, state: Readonly<UiMenuState>, theme: Readonly<UiMenuTheme>): void {
        const entityManager = this.entityManager;
        const box = entityManager.getComponent<UiBox>(entity, UiBox);
        if (box !== undefined) applyMenuBox(box, theme);
        const size = entityManager.getComponent<UiSize>(entity, UiSize);
        if (size !== undefined) applyMenuMinWidth(size, theme);
        const items = menu.items, rows = state.rows;
        const checkColumns = menuCheckColumns(items, theme), trailing = menuTrailingUnitsByRow(items, theme, uiTextMetricsOf(this.world));
        for (let index = 0; index < rows.length && index < items.length; index++) syncMenuRowParts(this.world, rows[index], items[index], index === state.highlighted, theme, checkColumns, trailing[index]);
    }

    private paintTitle(entity: Entity, theme: Readonly<UiMenuTheme>): void {
        const entityManager = this.entityManager;
        if (!entityManager.exists(entity)) return;
        const title = entityManager.getComponent<UiMenuBarTitle>(entity, UiMenuBarTitle);
        const barState = title === undefined ? undefined : entityManager.getComponent<UiMenuBarState>(title.bar, UiMenuBarState);
        const box = entityManager.getComponent<UiBox>(entity, UiBox);
        const text = entityManager.getComponent<UiText>(entity, UiText);
        const layout = entityManager.getComponent<UiLayout>(entity, UiLayout);
        if (layout !== undefined) syncMenuTitleSpacing(layout, theme);
        if (title === undefined || barState === undefined || box === undefined || text === undefined) return;
        const lit = barState.open === title.index || entityManager.getComponent<UiState>(entity, UiState)?.focused === true;
        const background = lit ? theme.highlightBackground : TextColor.DEFAULT;
        const hoveredBackground = lit ? theme.highlightBackground : theme.titleHoveredBackground;
        const foreground = lit ? theme.highlightForeground : theme.titleForeground;
        if (box.background !== background) box.background = background;
        if (box.hoveredBackground !== hoveredBackground) box.hoveredBackground = hoveredBackground;
        if (text.foreground !== foreground) text.foreground = foreground;
    }
}
