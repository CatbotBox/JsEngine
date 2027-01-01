import {TweenUiOffset, TweenUiOffsetSystem} from "@jsengine/engine/animation";
import {ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, Unchanged} from "@jsengine/engine/core";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {Input, InputDevice, lastInputDeviceOf} from "@jsengine/engine/input";
import {coveredScreenEdgesOf, ScreenSize} from "@jsengine/engine/rendering";
import {UiButton, UiLayout, UiList, UiListRow, UiModal, UiOffset, UiSize, UiTabsTheme} from "@jsengine/engine/ui";
import {ShopList, ShopListKind, ShopTouchButton, ShopTouchGap, ShopTouchPlace} from "./components";
import {shopTouchLayoutOf} from "./touchLayout";
import {slideEndOrPlace, swapPlaces} from "./touchPlace";
import {ShopSystem} from "./shopSystem";
import {ShopViewSystem} from "./shopViewSystem";
import {ShopSummaryViewSystem} from "./summaryView";
import {ShopConfig} from "../generated/resources";

const BUTTONS = {write: {touch: ShopTouchButton, button: UiButton}};
const GAPS = {write: {touch: ShopTouchGap, layout: UiLayout}};
const MODALS = {write: {touch: ShopTouchGap, modal: UiModal}};
const PLACES = {write: {touch: ShopTouchPlace, offset: UiOffset, size: UiSize}};
const LISTS = {read: {shopList: ShopList}, write: {list: UiList}};
const ROWS = {read: {row: UiListRow}, write: {layout: UiLayout}};
const CAMERA = {screenSize: ScreenSize};
const NO_ROWS = 0;
const SHORTEST_PANEL_ROWS = 12;
const ROUNDING_ROWS = 1e-6;
const ANY_HEIGHT = Number.POSITIVE_INFINITY;
const WHOLE_SCREEN = 1;
const HALF = 0.5;
const TEXT_HEIGHT = 1;
const FEWEST_ROWS = 1;
const RESTING_ROW_HEIGHT = new UiList().rowHeight;
const RESTING_TAB_PADDING_Y = new UiTabsTheme().paddingY;

function heightBelow(y: number, rows: number): number {
    return rows > NO_ROWS ? Math.max(SHORTEST_PANEL_ROWS, Math.floor(rows - y + ROUNDING_ROWS)) : ANY_HEIGHT;
}

export class ShopTouchLayoutSystem extends ShopSystem {
    private readonly _buttons = this.createEntityQuery([ShopTouchButton, UiButton]);
    private readonly _gaps = this.createEntityQuery([ShopTouchGap, UiLayout], [UiModal]);
    private readonly _modals = this.createEntityQuery([ShopTouchGap, UiModal]);
    private readonly _places = this.createEntityQuery([ShopTouchPlace, UiOffset, UiSize]);
    private readonly _lists = this.createEntityQuery([ShopList, UiList]);
    private readonly _cameras = this.createEntityQuery([ScreenSize]);
    private readonly _rows = this.createEntityQuery([UiListRow, UiLayout]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), TweenUiOffsetSystem, ShopViewSystem, ShopSummaryViewSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
    }

    onUpdate(): void {
        const shownLayout = shopTouchLayoutOf(this.world);
        if (this.world.resources.tryGet(Input)?.holdsKeyOrButton !== true) shownLayout.touched = lastInputDeviceOf(this.world) === InputDevice.Touch;
        const touched = shownLayout.touched;
        this._buttons.stream(BUTTONS, INCLUDING_DISABLED).consume(({touch, button}) => {
            if (touch.applied === touched) return Unchanged;
            touch.applied = touched;
            [touch.paddingX, button.paddingX] = [button.paddingX, touch.paddingX];
            [touch.paddingY, button.paddingY] = [button.paddingY, touch.paddingY];
            return undefined;
        });
        this._gaps.stream(GAPS, INCLUDING_DISABLED).consume(({touch, layout}) => {
            if (touch.applied === touched) return Unchanged;
            touch.applied = touched;
            [touch.gap, layout.gap] = [layout.gap, touch.gap ?? layout.gap];
            return undefined;
        });
        this._modals.stream(MODALS, INCLUDING_DISABLED).consume(({touch, modal}) => {
            if (touch.applied === touched) return Unchanged;
            touch.applied = touched;
            [touch.gap, modal.gap] = [modal.gap, touch.gap];
            return undefined;
        });
        this.fitStockList(touched, this.movePlaces(touched));
        this.centerRowTexts();
    }

    private uncoveredRows(): number {
        const {top, bottom} = coveredScreenEdgesOf(this.world), rows = this._cameras.tryGetSingleton(CAMERA)?.screenSize.y ?? NO_ROWS;
        return rows * (WHOLE_SCREEN - top - bottom);
    }

    private movePlaces(touched: boolean): number {
        const rows = this.uncoveredRows();
        let missingRows = NO_ROWS;
        this._places.stream(PLACES, ENTITIES_INCLUDING_DISABLED).consume(({entity, touch, offset, size}) => {
            const moved = touched && rows < touch.roomyRows, turned = touch.applied !== moved, slide = this.entityManager.getComponent<TweenUiOffset>(entity, TweenUiOffset);
            if (turned) {
                touch.applied = moved;
                swapPlaces(touch, offset, slide);
                [touch.anchorX, offset.anchorX] = [offset.anchorX, touch.anchorX];
                [touch.anchorY, offset.anchorY] = [offset.anchorY, touch.anchorY];
                [touch.height, size.height] = [size.height, touch.height];
            }
            const maxHeight = moved && size.heightMode === "fixed" ? heightBelow(slideEndOrPlace(offset, slide).y, rows) : ANY_HEIGHT;
            missingRows = Math.max(missingRows, size.height - maxHeight);
            if (!turned && size.maxHeight === maxHeight) return Unchanged;
            size.maxHeight = maxHeight;
            return undefined;
        });
        return missingRows;
    }

    private fitStockList(touched: boolean, missingRows: number): void {
        const {stockListHeight, tallestStockRow, shortestStockRow, tabPaddingY} = this.world.resources.get(ShopConfig).touchLayout;
        const tabs = this.world.resources.tryGet(UiTabsTheme), paddingY = touched ? tabPaddingY : RESTING_TAB_PADDING_Y;
        if (tabs !== undefined && tabs.paddingY !== paddingY) tabs.paddingY = paddingY;
        this._lists.stream(LISTS, ENTITIES_INCLUDING_DISABLED).consume(({shopList, list}) => {
            if (shopList.kind !== ShopListKind.Stock) return Unchanged;
            const fitting = Math.max(shortestStockRow, (stockListHeight - missingRows) / Math.max(FEWEST_ROWS, list.rowCount));
            const rowHeight = touched ? Math.min(tallestStockRow, fitting) : RESTING_ROW_HEIGHT;
            if (list.rowHeight === rowHeight) return Unchanged;
            list.rowHeight = rowHeight;
            return undefined;
        });
    }

    private centerRowTexts(): void {
        this._rows.stream(ROWS, INCLUDING_DISABLED).consume(({row, layout}) => {
            const rowHeight = this.entityManager.exists(row.list) ? this.entityManager.getComponent<UiList>(row.list, UiList)?.rowHeight : undefined;
            const paddingTop = ((rowHeight ?? TEXT_HEIGHT) - TEXT_HEIGHT) * HALF;
            if (layout.paddingTop === paddingTop) return Unchanged;
            layout.paddingTop = paddingTop;
            return undefined;
        });
    }
}
