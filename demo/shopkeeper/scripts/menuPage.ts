import {commandBufferOf, ENTITIES_INCLUDING_DISABLED, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {UiFocus} from "@jsengine/engine/ui";
import {ShopBehindPage, ShopMenuAction} from "./components";
import {CONFIG_FILE} from "./configFile";
import {clickedMenuAction, focusedMenuAction, focusFirstMenuButton, moveMenuFocus} from "./menuButtons";
import {menuStepOf, NO_MENU_STEP} from "./menuInput";
import {ShopPauseSystem} from "./pauseMenu";
import {ShopPage, shopRunRequestsOf} from "./runRequests";
import {playShopSound} from "./shopSounds";
import {ShopSystem} from "./shopSystem";
import {ShopTitleSystem} from "./titleMenu";
import {setUiShown} from "./uiWrites";
import {ShopConfig} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const NO_ENTITIES: readonly Entity[] = [];
const SHOWN = true;
const HIDDEN = false;
const BEHIND_PAGE = {read: {behind: ShopBehindPage}};

export interface PageInput {
    readonly action: ShopMenuAction | undefined;
    readonly rowSteps: number;
    readonly sideSteps: number;
}

export abstract class ShopPageSystem extends ShopSystem {
    private readonly _buttonOrder: Entity[] = [];
    private readonly _behindPage = this.createEntityQuery([ShopBehindPage]);
    private _actions!: ProjectInputActions;
    private _entities: readonly Entity[] = NO_ENTITIES;
    private _focusRoot: Entity = NULL_ENTITY;
    private _focusPending = false;

    protected abstract page(): ShopPage;
    protected abstract prefabField(): string;
    protected abstract prefabOrUndefined(config: ShopConfig): PrefabAsset | undefined;
    protected abstract firstFocusRoot(): Entity;
    protected abstract run(input: PageInput): void;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopTitleSystem, ShopPauseSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (shopRunRequestsOf(this.world).page !== this.page()) return;
        if (this._entities === NO_ENTITIES) {
            this.open();
            return;
        }
        if (this._focusRoot === NULL_ENTITY) this._focusRoot = this.firstFocusRoot();
        if (this._focusRoot !== NULL_ENTITY && this._focusPending && focusFirstMenuButton(this.world, this._focusRoot, this._buttonOrder)) this._focusPending = false;
        const input = this.world.resources.get(Input), actions = this._actions;
        const action = clickedMenuAction(this.world) ?? (input.actionPressed(actions.confirm) ? focusedMenuAction(this.world) : undefined);
        if (action !== undefined) playShopSound(this.world, this.world.resources.get(ShopConfig).sounds.menuConfirm);
        if (action === ShopMenuAction.ClosePage || input.actionPressed(actions.back) || input.actionPressed(actions.pause)) {
            this.back();
            return;
        }
        this.run({action, rowSteps: menuStepOf(this.world, actions.navigateUp, actions.navigateDown), sideSteps: menuStepOf(this.world, actions.navigateLeft, actions.navigateRight)});
    }

    protected opened(): void {
    }

    protected back(): void {
        this.close();
    }

    protected focusWithin(root: Entity): void {
        this._focusRoot = root;
        this._focusPending = true;
    }

    protected moveFocus(root: Entity, steps: number): void {
        if (steps !== NO_MENU_STEP) moveMenuFocus(this.world, root, steps, this._buttonOrder);
    }

    protected close(): void {
        const requests = shopRunRequestsOf(this.world), focused = requests.focusedBeforePage;
        this.turnTo(ShopPage.None);
        this.showBehindPage(SHOWN);
        requests.focusedBeforePage = NULL_ENTITY;
        if (this.world.entityManager.exists(focused)) this.world.resources.getOrCreate(UiFocus).focus(focused);
    }

    protected turnTo(page: ShopPage): void {
        const buffer = commandBufferOf(this.world), entityManager = this.world.entityManager;
        for (const entity of this._entities) {
            if (entityManager.exists(entity)) buffer.destroyEntity(entity);
        }
        this._entities = NO_ENTITIES;
        shopRunRequestsOf(this.world).page = page;
    }

    private open(): void {
        const requests = shopRunRequestsOf(this.world), prefab = requirePrefab(this.prefabOrUndefined(this.world.resources.get(ShopConfig)), this.prefabField(), CONFIG_FILE);
        if (requests.focusedBeforePage === NULL_ENTITY) requests.focusedBeforePage = this.world.resources.getOrCreate(UiFocus).focused;
        this._entities = this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), prefab).entities;
        this.showBehindPage(HIDDEN);
        this.focusWithin(NULL_ENTITY);
        this.opened();
    }

    private showBehindPage(shown: boolean): void {
        this._behindPage.stream(BEHIND_PAGE, ENTITIES_INCLUDING_DISABLED).forEach(({entity}) => setUiShown(this.world, entity, shown));
    }
}
