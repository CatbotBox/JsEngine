import {SettingRow, settingValueOf} from "@jsengine/engine/gameSettings";
import {requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {writeUiText} from "@jsengine/engine/ui";
import {GameMenu, MenuAxis} from "@jsengine/engine/ui/gameMenu";
import {ShopMenuAction, ShopMenuButton, ShopSettingsNotice} from "./components";
import {CONFIG_FILE} from "./configFile";
import {SETTINGS_PREFAB_FIELD} from "./loadedSettings";
import {ShopPageSystem} from "./menuPage";
import {ShopPage} from "./runRequests";
import {resetShopRecords} from "./shopRules";
import {ShopConfig} from "../generated/resources";

const RESET_CONFIRM_PREFAB_FIELD = "ShopConfig.resetConfirmPrefab";
const NO_TEXT = "";
const RESET_DONE = "Records cleared.";

export class ShopSettingsSystem extends ShopPageSystem {
    private readonly _resetConfirm = new GameMenu(this, ShopMenuButton, MenuAxis.Both);

    protected page(): ShopPage {
        return ShopPage.Settings;
    }

    protected prefab({settingsPrefab}: ShopConfig): PrefabAsset {
        return requirePrefab(settingsPrefab, SETTINGS_PREFAB_FIELD, CONFIG_FILE);
    }

    override onUpdate(): void {
        if (this._resetConfirm.isOpen) this.answerReset();
        else super.onUpdate();
    }

    protected run(action: ShopMenuAction | undefined): void {
        this.showSwitches();
        if (action !== ShopMenuAction.ResetRecords) return;
        this.menu.write(ShopSettingsNotice, NO_TEXT);
        this._resetConfirm.openOver(requirePrefab(this.world.resources.get(ShopConfig).resetConfirmPrefab, RESET_CONFIRM_PREFAB_FIELD, CONFIG_FILE), ShopMenuAction.CancelReset);
    }

    private answerReset(): void {
        const answer = this._resetConfirm.run(ShopMenuAction.CancelReset);
        if (answer === undefined) return;
        this._resetConfirm.close();
        if (answer !== ShopMenuAction.ConfirmReset) return;
        resetShopRecords(this.world);
        this.menu.write(ShopSettingsNotice, RESET_DONE);
    }

    private showSwitches(): void {
        for (const entity of this.menu.entities) {
            const row = this.entityManager.getComponent<SettingRow>(entity, SettingRow);
            if (row !== undefined && row.onText !== NO_TEXT) writeUiText(this.world, entity, settingValueOf(this.world, row.field) === true ? row.onText : row.offText);
        }
    }
}
