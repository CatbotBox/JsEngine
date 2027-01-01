import type {System} from "@jsengine/engine/core";
import {requirePrefab} from "@jsengine/engine/scene";
import {GameMenu, MenuAxis} from "@jsengine/engine/ui/gameMenu";
import {TanksConfig} from "../../../generated/resources";
import {TANKS_CONFIG_FILE} from "../../session";
import {resetTanksProgress} from "../../progress/progressLoading";
import {TanksMenuAction, TanksMenuButton} from "../menu/menuComponents";
import type {TanksMenu} from "../menu/menuPage";

const RESET_CONFIRM_PREFAB_FIELD = "TanksConfig.menu.resetConfirmPrefab";

export class ResetConfirm {
    private readonly _menu: TanksMenu;

    public constructor(private readonly _system: System) {
        this._menu = new GameMenu(_system, TanksMenuButton, MenuAxis.Both);
    }

    public get isOpen(): boolean {
        return this._menu.isOpen;
    }

    public open(): void {
        const prefab = requirePrefab(this._system.world.resources.get(TanksConfig).menu.resetConfirmPrefab, RESET_CONFIRM_PREFAB_FIELD, TANKS_CONFIG_FILE);
        this._menu.open(prefab, TanksMenuAction.CancelReset);
    }

    public run(): void {
        const action = this._menu.run(TanksMenuAction.CancelReset);
        if (action === undefined) return;
        this._menu.close();
        if (action === TanksMenuAction.ConfirmReset) resetTanksProgress(this._system.world);
    }

    public close(): void {
        this._menu.close();
    }
}
