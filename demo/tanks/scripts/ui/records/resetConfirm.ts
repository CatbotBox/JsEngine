import {NULL_ENTITY} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import type {Input} from "@jsengine/engine/input";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {closeUiModal, EMITS_CANCEL, UiEvents, UiModal, WITHOUT_CANCEL} from "@jsengine/engine/ui";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {TanksConfig} from "../../../generated/config";
import {TANKS_CONFIG_FILE} from "../../session";
import {resetTanksProgress} from "../../progress/progressLoading";
import {TanksMenuAction} from "../menu/menuComponents";
import {MenuNavigator, MenuPlacement} from "../menu/menuNavigator";
import {MenuSound, playChoiceSound, playMenuSound} from "../menu/menuSounds";
import {spawnMenuPrefab} from "../menu/spawnedMenus";

const RESET_CONFIRM_PREFAB_FIELD = "TanksConfig.menu.resetConfirmPrefab";

export class ResetConfirm {
    private readonly _menu = new MenuNavigator(MenuPlacement.Modal);
    private _awaitingSpawn = false;

    public open(world: World): void {
        const prefab = requirePrefab(world.resources.get(TanksConfig).menu.resetConfirmPrefab, RESET_CONFIRM_PREFAB_FIELD, TANKS_CONFIG_FILE);
        if (world.resources.get(PrefabSpawner).templateOf(prefab).rootComponentDefaults(UiModal) === undefined) {
            throw new Error(`Prefab "${prefab.sourcePath}" (${RESET_CONFIRM_PREFAB_FIELD}) needs a UiModal on its root entity`);
        }
        const spawned = spawnMenuPrefab(world, prefab, RESET_CONFIRM_PREFAB_FIELD);
        this._menu.bind(spawned.root, spawned.entities, TanksMenuAction.CancelReset);
        this._awaitingSpawn = true;
    }

    public isOpen(world: World): boolean {
        const root = this._menu.root, entityManager = world.entityManager;
        if (root === NULL_ENTITY) return false;
        if (!entityManager.exists(root)) return this._awaitingSpawn;
        this._awaitingSpawn = false;
        const modal = entityManager.getComponent<UiModal>(root, UiModal);
        return modal !== undefined && !modal.closing;
    }

    public wasDismissed(world: World): boolean {
        const root = this._menu.root, cancels = world.resources.tryGet(UiEvents)?.of("cancel");
        return root !== NULL_ENTITY && cancels !== undefined && cancels.some(cancel => cancel.target === root);
    }

    public run(world: World, input: Input, actions: ProjectInputActions): void {
        const root = this._menu.root;
        if (!world.entityManager.exists(root)) return;
        if (input.actionPressed(actions.menuBack)) {
            playMenuSound(world, MenuSound.Back);
            closeUiModal(world, root, EMITS_CANCEL);
            return;
        }
        const action = this._menu.chosenAction(world, input, actions);
        if (action !== undefined) playChoiceSound(world, action);
        if (action === TanksMenuAction.ConfirmReset) {
            resetTanksProgress(world);
            closeUiModal(world, root, WITHOUT_CANCEL);
        } else if (action === TanksMenuAction.CancelReset) {
            closeUiModal(world, root, EMITS_CANCEL);
        }
    }

    public forget(world: World): void {
        if (this.isOpen(world) && world.entityManager.exists(this._menu.root)) closeUiModal(world, this._menu.root, WITHOUT_CANCEL);
        this._menu.unbind();
        this._awaitingSpawn = false;
    }
}
