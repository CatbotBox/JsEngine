import {BeforeTranslationSystemGroup, commandBufferOf, INCLUDING_DISABLED, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor, World} from "@jsengine/engine/core";
import {quittingOffered} from "@jsengine/engine/hostWindow";
import {TextColor, WHITE_RGB} from "@jsengine/engine/rendering";
import {COLUMN_METRICS, formatHudLines, formatHudText, UiButton, UiImage, UiInteractable, uiTextMetricsOf} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {TanksConfig, TanksRun, TanksRunOptions} from "../../../generated/config";
import type {DifficultyConfig, TitleText} from "../../../generated/config";
import {fineArtOf} from "../../art/tanksArt";
import {difficultyAt, stageArenaOf} from "../../campaign";
import {isConnectingClient} from "../../session";
import {ControlHintValues} from "../../hud/controlHints";
import {showUiText} from "../../hud/uiTexts";
import {stageStarsOn, starTotalOn} from "../../progress/campaignProgress";
import {highScoreTableOf} from "../../progress/highScores";
import {highScoresOf, RecordTable, tanksProgressOf} from "../../progress/progress";
import type {TanksProgress} from "../../progress/progress";
import {STARS_PER_STAGE, stageStarsTextOf} from "../../progress/stageStars";
import type {StageStars} from "../../progress/stageStars";
import {isDifficultyUnlocked} from "../../progress/unlocks";
import {TanksTitleMenuSystem} from "./titleMenuSystem";
import {titleMenuOf} from "./titleMenu";
import {choosesTitleStage, titleStageOf} from "./titleStages";
import {TanksTitle} from "./titleComponents";
import {TitleLogoImage} from "./titleLogoImage";

const LINE_SEPARATOR = "\n";
const NO_REVISION = -1;
const NO_CHOICE = -1;
const BEST_RUN = 0;
const FIRST_STAGE_NUMBER = 1;
const NO_TEXT = "";

function bestRunTextOf(config: TanksConfig, progress: TanksProgress, difficulty: DifficultyConfig, run: TanksRun): string {
    const text = config.hud.title, survival = run === TanksRun.Survival;
    const best = highScoreTableOf(highScoresOf(progress, survival ? RecordTable.Survival : RecordTable.Solo), difficulty.name)[BEST_RUN];
    if (survival && best === undefined) return text.recordsPlaceholder;
    if (survival) return formatHudText(config.survival.hud.bestRunFormat, {score: best.score, wave: best.stage, kills: best.kills, difficulty: difficulty.name});
    const stages = config.stages.length, stars = starTotalOn(progress.campaign, difficulty.name, stages);
    const bestRun = best === undefined ? text.recordsPlaceholder : formatHudText(text.bestRunFormat, {score: best.score, stage: best.stage, stages, kills: best.kills, difficulty: difficulty.name});
    return formatHudText(config.hud.stars.totalFormat, {bestRun, stars, most: stages * STARS_PER_STAGE});
}

function runNameOf(config: TanksConfig, run: TanksRun): string {
    switch (run) {
        case TanksRun.Campaign:
            return config.survival.hud.campaignName;
        case TanksRun.Survival:
            return config.survival.hud.survivalName;
    }
}

function stageRowTextOf(config: TanksConfig, run: TanksRun, stage: number, choosable: boolean, stars: StageStars): string {
    if (run === TanksRun.Survival) return config.survival.hud.stageRowText;
    const text = config.hud.title, values = {stage: stage + FIRST_STAGE_NUMBER, stages: config.stages.length, arena: stageArenaOf(config, stage).name, stars: stageStarsTextOf(config.hud.stars, stars)};
    return formatHudText(choosable ? text.stageFormat : text.onlyStageFormat, values);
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
    private _shownStage = NO_CHOICE;
    private _shownRun: TanksRun | undefined;
    private _shownBlocks: boolean | undefined;
    private _shownCanQuit: boolean | undefined;
    private _shownArt: number | undefined;
    private readonly _logoImage = new TitleLogoImage();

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
        const stage = titleStageOf(this.world);
        const hints = this._hints.of(this.world), blocks = uiTextMetricsOf(this.world) !== COLUMN_METRICS, canQuit = quittingOffered(this.world), art = fineArtOf(this.world)?.pixelsPerUnit;
        if (title === this._shownTitle && hints === this._shownHints && connecting === this._shownConnecting && progress.revision === this._shownRevision && choice === this._shownChoice
            && stage === this._shownStage && run === this._shownRun && blocks === this._shownBlocks && canQuit === this._shownCanQuit && art === this._shownArt) return;
        this._shownTitle = title;
        this._shownHints = hints;
        this._shownConnecting = connecting;
        this._shownRevision = progress.revision;
        this._shownChoice = choice;
        this._shownStage = stage;
        this._shownRun = run;
        this._shownBlocks = blocks;
        this._shownCanQuit = canQuit;
        this._shownArt = art;
        const config = this.world.resources.get(TanksConfig), hud = config.hud, text = hud.title;
        this.showLogo(title.logo, text, blocks);
        showUiText(this.world, title.hints, formatHudLines(canQuit ? text.hintLines : text.withoutQuitHintLines, hints).join(LINE_SEPARATOR), hud.dimTextRgb);
        const difficulty = difficultyAt(config, choice), unlocked = isDifficultyUnlocked(config, progress.unlocks, choice);
        showUiText(this.world, title.mode, formatHudText(config.survival.hud.modeFormat, {mode: runNameOf(config, run)}), hud.textRgb);
        showUiText(this.world, title.difficulty, formatHudText(text.difficultyFormat, {difficulty: difficulty.name}), hud.textRgb);
        this.showStageRow(title.stage, config, run, stage, stageStarsOn(progress.campaign, difficulty.name, stage));
        paintButton(this.world, title.difficulty, unlocked ? TextColor.DEFAULT : TextColor.packedRgb(text.lockedRgb));
        const note = connecting ? hud.connectingStatus : unlocked ? difficulty.description : formatHudText(text.lockedFormat, {hint: difficulty.unlock.hint});
        showUiText(this.world, title.note, note, unlocked || connecting ? hud.dimTextRgb : text.lockedRgb);
        showUiText(this.world, title.records, bestRunTextOf(config, progress, difficulty, run), hud.textRgb);
    }

    private showStageRow(entity: Entity, config: TanksConfig, run: TanksRun, stage: number, stars: StageStars): void {
        if (entity === NULL_ENTITY) return;
        const choosable = choosesTitleStage(this.world), interactable = this.world.entityManager.getComponent<UiInteractable>(entity, UiInteractable);
        showUiText(this.world, entity, stageRowTextOf(config, run, stage, choosable, stars), config.hud.textRgb);
        if (interactable !== undefined && interactable.disabled === choosable) interactable.disabled = !choosable;
    }

    private showLogo(entity: Entity, text: TitleText, blocks: boolean): void {
        showUiText(this.world, entity, blocks ? NO_TEXT : text.logoLines.join(LINE_SEPARATOR), text.logoRgb);
        if (entity === NULL_ENTITY) return;
        const fine = fineArtOf(this.world)?.logo(text.logoLines, text.logoRgb), tint = fine === undefined ? text.logoRgb : WHITE_RGB;
        const imageOrNone = fine ?? (blocks ? this._logoImage.of(text.logoLines) : undefined);
        const image = this.world.entityManager.getComponent<UiImage>(entity, UiImage);
        if (image === undefined) {
            if (imageOrNone !== undefined) commandBufferOf(this.world).addComponent(entity, Object.assign(new UiImage(), {image: imageOrNone, tint}));
            return;
        }
        if (image.image !== imageOrNone) image.image = imageOrNone;
        if (image.tint !== tint) image.tint = tint;
    }
}
