import {BeforeTranslationSystemGroup, commandBufferOf, INCLUDING_DISABLED, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {formatHudText} from "@jsengine/engine/ui";
import {TanksConfig} from "../../generated/resources";
import {currentStageIndexOf, currentWaveOf} from "../campaign";
import {playsCampaign, playsSurvival} from "../session";
import {waveNumberOf} from "../survival/survivalWaves";
import {TanksHud} from "./hudComponents";
import {HudSystem} from "./hudSystem";
import {showUiText, TextMemo} from "./uiTexts";

const FIRST_STAGE_NUMBER = 1;
const SURVIVAL_KEY = -1;

export class StageHudSystem extends System {
    private _huds = this.createEntityQuery([TanksHud]);
    private readonly _stageText = new TextMemo();

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [HudSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._huds);
    }

    onUpdate(): void {
        const stageEntity = this._huds.tryGetSingleton({hud: TanksHud}, INCLUDING_DISABLED)?.hud.stage ?? NULL_ENTITY;
        if (stageEntity === NULL_ENTITY || !this.world.entityManager.exists(stageEntity)) return;
        const campaign = playsCampaign(this.world), entities = this.world.entityManager;
        if (entities.isEnabled(stageEntity) !== campaign) commandBufferOf(this.world).setEnabledState(stageEntity, campaign);
        if (!campaign) return;
        const config = this.world.resources.get(TanksConfig);
        if (playsSurvival(this.world)) this.showWave(config);
        else this.showStage(config);
        showUiText(this.world, stageEntity, this._stageText.text, config.hud.textRgb);
    }

    private showStage(config: TanksConfig): void {
        const stage = currentStageIndexOf(this.world) + FIRST_STAGE_NUMBER, stages = config.stages.length;
        if (this._stageText.isStale(stage, stages)) this._stageText.remember(stage, formatHudText(config.hud.stageFormat, {stage, stages}), stages);
    }

    private showWave(config: TanksConfig): void {
        const wave = waveNumberOf(currentWaveOf(this.world));
        if (this._stageText.isStale(wave, SURVIVAL_KEY)) this._stageText.remember(wave, formatHudText(config.survival.hud.waveFormat, {wave}), SURVIVAL_KEY);
    }
}
