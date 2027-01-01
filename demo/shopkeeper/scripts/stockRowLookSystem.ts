import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {listThemeOf, UiLayoutSystem, UiListLookSystem, UiListRow, UiText} from "@jsengine/engine/ui";
import {ShopList, ShopListKind} from "./components";
import {isMissingAtCounter} from "./goods";
import {soldItemsOf} from "./shopUpgrades";
import {ShopConfig, ShopState} from "../generated/resources";

const ROWS = {read: {row: UiListRow}, write: {text: UiText}};

export class ShopStockRowLookSystem extends System {
    private readonly _rows = this.createEntityQuery([UiListRow, UiText]);

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override derivesOnlyPresentation(): boolean {
        return true;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiListLookSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopState);
        this.requireAnyForUpdate(this._rows);
    }

    onUpdate(): void {
        const config = this.world.resources.get(ShopConfig), state = this.world.resources.get(ShopState), theme = listThemeOf(this.world);
        const items = soldItemsOf(config, state), entityManager = this.world.entityManager;
        this._rows.stream(ROWS).consume(({row, text}) => {
            const item = items[row.index];
            if (item === undefined || !entityManager.exists(row.list) || entityManager.getComponent<ShopList>(row.list, ShopList)?.kind !== ShopListKind.Stock) return Unchanged;
            const warning = config.delivery.foreground, missing = isMissingAtCounter(state, item);
            if (missing === (text.foreground === warning)) return Unchanged;
            text.foreground = missing ? warning : row.selected ? theme.selectedRowForeground : theme.rowForeground;
            return undefined;
        });
    }
}
