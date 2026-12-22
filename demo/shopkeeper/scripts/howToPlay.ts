import {commandBufferOf, INCLUDING_DISABLED, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {Input, lastInputDeviceOf} from "@jsengine/engine/input";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {UiFocus} from "@jsengine/engine/ui";
import {ShopHowToPlay, ShopMenuAction} from "./components";
import {CONFIG_FILE} from "./configFile";
import {hintTextFor} from "./controlHints";
import {clickedMenuAction, focusedMenuAction, focusFirstMenuButton} from "./menuButtons";
import {menuStepOf, NO_MENU_STEP} from "./menuInput";
import {ShopPauseSystem} from "./pauseMenu";
import {shopRunRequestsOf} from "./runRequests";
import {ShopSystem} from "./shopSystem";
import {ShopTitleSystem} from "./titleMenu";
import {setUiShown, showUiText} from "./uiWrites";
import {ShopConfig} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const HOW_TO_PLAY_PREFAB_FIELD = "ShopConfig.howToPlay.prefab";
const PANELS = {panel: ShopHowToPlay};
const NO_ENTITIES: readonly Entity[] = [];
const FIRST_PAGE = 0;
const CONTROLS_PAGES = 1;
const PREVIOUS_PAGE = -1;
const NEXT_PAGE = 1;
const PAGE_NUMBER_OFFSET = 1;

export class ShopHowToPlaySystem extends ShopSystem {
    private readonly _panels = this.createEntityQuery([ShopHowToPlay]);
    private readonly _buttonOrder: Entity[] = [];
    private _actions!: ProjectInputActions;
    private _entities: readonly Entity[] = NO_ENTITIES;
    private _focusedBefore: Entity = NULL_ENTITY;
    private _focusPending = false;
    private _page = FIRST_PAGE;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopTitleSystem, ShopPauseSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (!shopRunRequestsOf(this.world).howToPlayOpen) return;
        if (this._entities === NO_ENTITIES) {
            this.open();
            return;
        }
        const panel = this._panels.tryGetSingleton(PANELS, INCLUDING_DISABLED)?.panel;
        if (panel === undefined) return;
        if (this._focusPending && focusFirstMenuButton(this.world, panel.back, this._buttonOrder)) this._focusPending = false;
        const input = this.world.resources.get(Input), actions = this._actions;
        const action = clickedMenuAction(this.world) ?? (input.actionPressed(actions.confirm) ? focusedMenuAction(this.world) : undefined);
        if (action === ShopMenuAction.CloseHowToPlay || input.actionPressed(actions.back) || input.actionPressed(actions.pause)) {
            this.close();
            return;
        }
        this.turnPages(menuStepOf(this.world, actions.navigateLeft, actions.navigateRight));
        if (action === ShopMenuAction.PreviousPage) this.turnPages(PREVIOUS_PAGE);
        if (action === ShopMenuAction.NextPage) this.turnPages(NEXT_PAGE);
        this.showPage(panel);
    }

    private open(): void {
        const prefab = requirePrefab(this.world.resources.get(ShopConfig).howToPlay.prefab, HOW_TO_PLAY_PREFAB_FIELD, CONFIG_FILE);
        this._focusedBefore = this.world.resources.getOrCreate(UiFocus).focused;
        this._entities = this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), prefab).entities;
        this._focusPending = true;
        this._page = FIRST_PAGE;
    }

    private close(): void {
        const buffer = commandBufferOf(this.world), entityManager = this.world.entityManager;
        for (const entity of this._entities) {
            if (entityManager.exists(entity)) buffer.destroyEntity(entity);
        }
        this._entities = NO_ENTITIES;
        shopRunRequestsOf(this.world).howToPlayOpen = false;
        if (entityManager.exists(this._focusedBefore)) this.world.resources.getOrCreate(UiFocus).focus(this._focusedBefore);
    }

    private pageCount(): number {
        return this.world.resources.get(ShopConfig).howToPlay.pages.length + CONTROLS_PAGES;
    }

    private turnPages(steps: number): void {
        if (steps !== NO_MENU_STEP) this._page = Math.min(this.pageCount() - PAGE_NUMBER_OFFSET, Math.max(FIRST_PAGE, this._page + steps));
    }

    private showPage(panel: Readonly<ShopHowToPlay>): void {
        const {pages, controls} = this.world.resources.get(ShopConfig).howToPlay, page = pages[this._page], device = lastInputDeviceOf(this.world);
        const showsControls = page === undefined;
        showUiText(this.world, panel.title, `How to play: ${page?.title ?? controls.title}`);
        showUiText(this.world, panel.text, page?.text ?? "");
        showUiText(this.world, panel.page, `Page ${this._page + PAGE_NUMBER_OFFSET} of ${this.pageCount()}`);
        showUiText(this.world, panel.actions, controls.actions);
        showUiText(this.world, panel.buttons, hintTextFor(controls.buttons, device));
        showUiText(this.world, panel.note, hintTextFor(controls.note, device));
        setUiShown(this.world, panel.text, !showsControls);
        setUiShown(this.world, panel.controls, showsControls);
        setUiShown(this.world, panel.note, showsControls);
    }
}
