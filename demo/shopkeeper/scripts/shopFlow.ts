import {commandBufferOf, ENTITIES_INCLUDING_DISABLED} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor, World} from "@jsengine/engine/core";
import {SceneLoadCancelledError, SceneLoader} from "@jsengine/engine/scene";
import {closeUiModal, WITHOUT_CANCEL} from "@jsengine/engine/ui";
import {Customer, ShopDaySummary, ShopSalePopup} from "./components";
import {ShopPauseSystem} from "./pauseMenu";
import {ShopOpening, shopRunRequestsOf} from "./runRequests";
import type {ShopRunRequests} from "./runRequests";
import {ShopActionSystem} from "./shopActionSystem";
import {continueSavedShop, reloadShopState, startNewShop} from "./shopRules";
import {hasSavedShop} from "./shopSave";
import {ShopSystem} from "./shopSystem";
import {ShopTitleSystem} from "./titleMenu";
import {ShopPhase, ShopRunOptions, ShopState} from "../generated/config";

export const TITLE_SCENE_FILE = "scenes/title.scene.json";
export const SHOP_SCENE_FILE = "scenes/shop.scene.json";

const SUMMARY_ROWS = {read: {summary: ShopDaySummary}};

export function loadSceneLoggingFailures(world: World, path: string): Promise<void> {
    return world.resources.get(SceneLoader).load(path)
        .then(() => undefined)
        .catch(error => {
            if (!(error instanceof SceneLoadCancelledError)) console.error(`Shopkeeper could not load the scene ${path}`, error);
        });
}

export class ShopFlowSystem extends ShopSystem {
    private readonly _customers = this.createEntityQuery([Customer]);
    private readonly _popups = this.createEntityQuery([ShopSalePopup]);
    private readonly _summaries = this.createEntityQuery([ShopDaySummary]);
    private readonly _openSummaries: Entity[] = [];
    private _sceneLoading = false;
    private _pendingOpening: ShopOpening = ShopOpening.None;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopTitleSystem, ShopPauseSystem, ShopActionSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopState);
    }

    onUpdate(): void {
        const requests = shopRunRequestsOf(this.world);
        if (requests.returnToTitle) {
            requests.returnToTitle = false;
            requests.opening = ShopOpening.None;
            this.returnToTitle();
            return;
        }
        this.takeOpening(requests);
        if (this._sceneLoading) return;
        if (this._pendingOpening !== ShopOpening.None) {
            if (this.activeScenePath() === SHOP_SCENE_FILE) this.open(this._pendingOpening);
            this._pendingOpening = ShopOpening.None;
            return;
        }
        if (this.world.resources.get(ShopState).phase === ShopPhase.Title && this.activeScenePath() === SHOP_SCENE_FILE) this.open(ShopOpening.Continue);
    }

    private takeOpening(requests: ShopRunRequests): void {
        const opening = requests.opening;
        if (opening === ShopOpening.None) return;
        requests.opening = ShopOpening.None;
        if (this._sceneLoading || this._pendingOpening !== ShopOpening.None) return;
        this._pendingOpening = opening;
        this.loadScene(SHOP_SCENE_FILE);
    }

    private open(opening: ShopOpening): void {
        if (opening === ShopOpening.Continue && hasSavedShop(this.world)) continueSavedShop(this.world);
        else startNewShop(this.world, this.world.resources.get(ShopRunOptions).difficulty);
    }

    private returnToTitle(): void {
        const buffer = commandBufferOf(this.world);
        buffer.destroyQuery(this._customers);
        buffer.destroyQuery(this._popups);
        this.closeSummaries();
        reloadShopState(this.world);
        this._pendingOpening = ShopOpening.None;
        this.loadScene(TITLE_SCENE_FILE);
    }

    private closeSummaries(): void {
        const open = this._openSummaries;
        open.length = 0;
        this._summaries.stream(SUMMARY_ROWS, ENTITIES_INCLUDING_DISABLED).consume(({entity}) => {
            open.push(entity);
        });
        for (const summary of open) closeUiModal(this.world, summary, WITHOUT_CANCEL);
    }

    private activeScenePath(): string | undefined {
        return this.world.resources.get(SceneLoader).active()?.path;
    }

    private loadScene(path: string): void {
        this._sceneLoading = true;
        void loadSceneLoggingFailures(this.world, path).finally(() => {
            this._sceneLoading = false;
        });
    }
}
