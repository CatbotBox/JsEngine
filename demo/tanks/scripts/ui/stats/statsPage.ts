import {commandBufferOf, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import type {Input} from "@jsengine/engine/input";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {TanksConfig} from "../../../generated/config";
import {tanksProgressOf} from "../../progress/progress";
import {TanksMenuAction} from "../menu/menuComponents";
import {MenuNavigator} from "../menu/menuNavigator";
import {MenuSound, playMenuSound} from "../menu/menuSounds";
import {destroyMenuEntities, showMenuText, spawnMenuPrefab} from "../menu/spawnedMenus";
import {TanksStatsLabels, TanksStatsValues} from "./statsComponents";
import {statsLabelsText, statsValuesText} from "./statsText";

const STATS_PREFAB_FIELD = "TanksConfig.menu.statsPrefab";
const SHOWN = true;
const HIDDEN = false;

export class StatsPage {
    private readonly _menu = new MenuNavigator();
    private _hiddenMenu: Entity = NULL_ENTITY;
    private _open = false;
    private _textShown = false;

    public get isOpen(): boolean {
        return this._open;
    }

    public open(world: World, menuToHide: Entity): void {
        const spawned = spawnMenuPrefab(world, world.resources.get(TanksConfig).menu.statsPrefab, STATS_PREFAB_FIELD);
        this._menu.bind(spawned.root, spawned.entities, TanksMenuAction.CloseStats);
        this._hiddenMenu = menuToHide;
        this._open = true;
        this._textShown = false;
        commandBufferOf(world).setEnabledState(menuToHide, HIDDEN);
    }

    public run(world: World, input: Input, actions: ProjectInputActions): void {
        this.showText(world);
        if (this._menu.chosenAction(world, input, actions) !== TanksMenuAction.CloseStats && !input.actionPressed(actions.menuBack)) return;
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
        const config = world.resources.get(TanksConfig), hud = config.hud;
        showMenuText(world, this._menu.spawnedEntities, TanksStatsLabels, statsLabelsText(config.stats), hud.dimTextRgb);
        showMenuText(world, this._menu.spawnedEntities, TanksStatsValues, statsValuesText(config.stats, config.freeForAll.hud, tanksProgressOf(world).stats), hud.textRgb);
    }
}
