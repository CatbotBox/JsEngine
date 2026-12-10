import {BeforeTranslationSystemGroup, commandBufferOf, INCLUDING_DISABLED, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor, World} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {formatHudLines, formatHudText, UiButton} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {TanksConfig, TanksRun, TanksRunOptions} from "../../../generated/config";
import type {DifficultyConfig} from "../../../generated/config";
import {difficultyAt} from "../../campaign";
import {isConnectingClient} from "../../session";
import {ControlHintValues} from "../../hud/controlHints";
import {showUiText} from "../../hud/uiTexts";
import {highScoreTableOf} from "../../progress/highScores";
import {highScoresOf, RecordTable, tanksProgressOf} from "../../progress/progress";
import type {TanksProgress} from "../../progress/progress";
import {isDifficultyUnlocked} from "../../progress/unlocks";
import {TanksTitleMenuSystem} from "./titleMenuSystem";
import {titleMenuOf} from "./titleMenu";
import {TanksTitle} from "./titleComponents";

const LINE_SEPARATOR = "\n";
const NO_REVISION = -1;
const NO_CHOICE = -1;
const BEST_RUN = 0;
const NO_STATUS = "";

function bestRunTextOf(config: TanksConfig, progress: TanksProgress, difficulty: DifficultyConfig, run: TanksRun): string {
    const text = config.hud.title, survival = run === TanksRun.Survival;
    const best = highScoreTableOf(highScoresOf(progress, survival ? RecordTable.Survival : RecordTable.Solo), difficulty.name)[BEST_RUN];
    if (best === undefined) return text.recordsPlaceholder;
    if (survival) return formatHudText(config.survival.hud.bestRunFormat, {score: best.score, wave: best.stage, kills: best.kills, difficulty: difficulty.name});
    return formatHudText(text.bestRunFormat, {score: best.score, stage: best.stage, stages: config.stages.length, kills: best.kills, difficulty: difficulty.name});
}

function runNameOf(config: TanksConfig, run: TanksRun): string {
    switch (run) {
        case TanksRun.Campaign:
            return config.survival.hud.campaignName;
        case TanksRun.Survival:
            return config.survival.hud.survivalName;
    }
}

function paintButton(world: World, entity: Entity, foreground: TextColor): void {
    if (entity === NULL_ENTITY) return;
    const button = world.entityManager.getComponent<UiButton>(entity, UiButton);
    if (button !== undefined && button.foreground !== foreground) button.foreground = foreground;
}

export class TanksTitleTextSystem extends System {
    private _titles = this.createEntityQuery([TanksTitle]);
    private _shownTitle: Readonly<TanksTitle> | undefined;
    private readonly _hints = new ControlHintValues();
    private _shownHints: HudValues | undefined;
    private _shownConnecting: boolean | undefined;
    private _shownRevision = NO_REVISION;
    private _shownChoice = NO_CHOICE;
    private _shownRun: TanksRun | undefined;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TanksTitleMenuSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._titles);
    }

    onUpdate(): void {
        const title = this._titles.tryGetSingleton({title: TanksTitle}, INCLUDING_DISABLED)?.title;
        const connecting = isConnectingClient(this.world);
        const progress = tanksProgressOf(this.world), choice = titleMenuOf(this.world).difficulty;
        const run = this.world.resources.tryGet(TanksRunOptions)?.run ?? TanksRun.Campaign;
        if (title === undefined) return;
        const hints = this._hints.of(this.world);
        if (title === this._shownTitle && hints === this._shownHints && connecting === this._shownConnecting && progress.revision === this._shownRevision && choice === this._shownChoice
            && run === this._shownRun) return;
        this._shownTitle = title;
        this._shownHints = hints;
        this._shownConnecting = connecting;
        this._shownRevision = progress.revision;
        this._shownChoice = choice;
        this._shownRun = run;
        const config = this.world.resources.get(TanksConfig), hud = config.hud, text = hud.title;
        showUiText(this.world, title.logo, text.logoLines.join(LINE_SEPARATOR), text.logoRgb);
        showUiText(this.world, title.hints, formatHudLines(text.hintLines, hints).join(LINE_SEPARATOR), hud.dimTextRgb);
        this.showStatus(title.status, connecting ? hud.connectingStatus : NO_STATUS, hud.dimTextRgb);
        const difficulty = difficultyAt(config, choice), unlocked = isDifficultyUnlocked(config, progress.unlocks, choice);
        showUiText(this.world, title.mode, formatHudText(config.survival.hud.modeFormat, {mode: runNameOf(config, run)}), hud.textRgb);
        showUiText(this.world, title.difficulty, formatHudText(text.difficultyFormat, {difficulty: difficulty.name}), hud.textRgb);
        paintButton(this.world, title.difficulty, unlocked ? TextColor.DEFAULT : TextColor.packedRgb(text.lockedRgb));
        const note = unlocked ? difficulty.description : formatHudText(text.lockedFormat, {hint: difficulty.unlock.hint});
        showUiText(this.world, title.note, note, unlocked ? hud.dimTextRgb : text.lockedRgb);
        showUiText(this.world, title.records, bestRunTextOf(config, progress, difficulty, run), hud.textRgb);
    }

    private showStatus(entity: Entity, text: string, rgb: number): void {
        showUiText(this.world, entity, text, rgb);
        const shown = text !== NO_STATUS, entityManager = this.world.entityManager;
        if (entity !== NULL_ENTITY && entityManager.exists(entity) && entityManager.isEnabled(entity) !== shown) commandBufferOf(this.world).setEnabledState(entity, shown);
    }
}
