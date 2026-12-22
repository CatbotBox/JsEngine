import {commandBufferOf, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import type {Input} from "@jsengine/engine/input";
import type {PrefabAsset} from "@jsengine/engine/scene";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {TanksConfig} from "../../../generated/config";
import type {MenuConfig} from "../../../generated/config";
import type {TanksMenuAction} from "./menuComponents";
import {MenuNavigator} from "./menuNavigator";
import {MenuSound, playMenuSound} from "./menuSounds";
import {destroyMenuEntities, spawnMenuPrefab} from "./spawnedMenus";

const SHOWN = true;
const HIDDEN = false;

export interface MenuPageContent {
    readonly prefabField: string;
    readonly closeAction: TanksMenuAction;
    prefabOf(menu: MenuConfig): PrefabAsset | undefined;
    showText(world: World, entities: readonly Entity[]): void;
}

export class MenuPage {
    private readonly _menu = new MenuNavigator();
    private _hiddenMenu: Entity = NULL_ENTITY;
    private _open = false;
    private _textShown = false;

    public constructor(private readonly _content: MenuPageContent) {
    }

    public get isOpen(): boolean {
        return this._open;
    }

    public open(world: World, menuToHide: Entity): void {
        const spawned = spawnMenuPrefab(world, this._content.prefabOf(world.resources.get(TanksConfig).menu), this._content.prefabField);
        this._menu.bind(spawned.root, spawned.entities, this._content.closeAction);
        this._hiddenMenu = menuToHide;
        this._open = true;
        this._textShown = false;
        commandBufferOf(world).setEnabledState(menuToHide, HIDDEN);
    }

    public run(world: World, input: Input, actions: ProjectInputActions): void {
        this.showText(world);
        const closes = this._menu.chosenAction(world, input, actions) === this._content.closeAction;
        if (!closes && !input.actionPressed(actions.menuBack) && !input.actionPressed(actions.pause)) return;
        playMenuSound(world, MenuSound.Back);
        this.close(world);
    }

    public close(world: World): void {
        if (!this._open) return;
        destroyMenuEntities(world, this._menu.spawnedEntities);
        this._menu.unbind();
        if (world.entityManager.exists(this._hiddenMenu)) commandBufferOf(world).setEnabledState(this._hiddenMenu, SHOWN);
        this._hiddenMenu = NULL_ENTITY;
        this._open = false;
    }

    private showText(world: World): void {
        if (this._textShown || !world.entityManager.exists(this._menu.root)) return;
        this._textShown = true;
        this._content.showText(world, this._menu.spawnedEntities);
    }
}
