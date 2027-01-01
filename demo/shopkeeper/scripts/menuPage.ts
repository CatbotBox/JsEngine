import type {System, SystemCtor} from "@jsengine/engine/core";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {GameMenu, MenuAxis} from "@jsengine/engine/ui/gameMenu";
import {ShopMenuAction, ShopMenuButton} from "./components";
import {ShopPauseSystem} from "./pauseMenu";
import {ShopPage, shopRunRequestsOf} from "./runRequests";
import {ShopSystem} from "./shopSystem";
import {ShopTitleSystem} from "./titleMenu";
import {ShopConfig} from "../generated/resources";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

export abstract class ShopPageSystem extends ShopSystem {
    protected readonly menu = new GameMenu(this, ShopMenuButton, this.axis());
    protected actions!: ProjectInputActions;

    protected abstract page(): ShopPage;
    protected abstract prefab(config: ShopConfig): PrefabAsset;
    protected abstract run(action: ShopMenuAction | undefined): void;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopTitleSystem, ShopPauseSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const requests = shopRunRequestsOf(this.world);
        if (requests.page !== this.page()) return;
        if (!this.menu.isOpen) {
            if (!this.canOpen()) return;
            this.menu.openOver(this.prefab(this.world.resources.get(ShopConfig)));
            this.opened();
            return;
        }
        const action = this.menu.run(ShopMenuAction.ClosePage);
        if (action !== ShopMenuAction.ClosePage) {
            this.run(action);
            return;
        }
        this.close();
    }

    protected close(): void {
        this.menu.close();
        shopRunRequestsOf(this.world).page = this.pageBehind();
    }

    protected canOpen(): boolean {
        return true;
    }

    protected axis(): MenuAxis {
        return MenuAxis.Vertical;
    }

    protected opened(): void {
    }

    protected pageBehind(): ShopPage {
        return ShopPage.None;
    }
}
