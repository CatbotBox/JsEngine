import {BeforeTranslationSystemGroup, INCLUDING_DISABLED, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor, World} from "@jsengine/engine/core";
import {InputMap} from "@jsengine/engine/input";
import {TextColor} from "@jsengine/engine/rendering";
import {formatHudLines, formatHudText, UiButton} from "@jsengine/engine/ui";
import {TanksConfig} from "../../../generated/config";
import type {DifficultyConfig} from "../../../generated/config";
import {difficultyAt} from "../../campaign";
import {isConnectingClient} from "../../session";
import {controlValuesOf} from "../../hud/controlsText";
import {showUiText} from "../../hud/uiTexts";
import {highScoreTableOf} from "../../progress/highScores";
import {tanksProgressOf} from "../../progress/progress";
import type {TanksProgress} from "../../progress/progress";
import {isDifficultyUnlocked} from "../../progress/unlocks";
import {TanksTitleMenuSystem} from "./titleMenuSystem";
import {titleChoiceOf} from "./titleChoice";
import {TanksTitle} from "./titleComponents";

const LINE_SEPARATOR = "\n";
const NO_REVISION = -1;
const NO_CHOICE = -1;
const BEST_RUN = 0;

function bestRunTextOf(config: TanksConfig, progress: TanksProgress, difficulty: DifficultyConfig): string {
    const text = config.hud.title, best = highScoreTableOf(progress.highScores, difficulty.name)[BEST_RUN];
    if (best === undefined) return text.recordsPlaceholder;
    return formatHudText(text.bestRunFormat, {score: best.score, stage: best.stage, stages: config.stages.length, kills: best.kills, difficulty: difficulty.name});
}

function paintButton(world: World, entity: Entity, foreground: TextColor): void {
    if (entity === NULL_ENTITY) return;
    const button = world.entityManager.getComponent<UiButton>(entity, UiButton);
    if (button !== undefined && button.foreground !== foreground) button.foreground = foreground;
}

export class TanksTitleTextSystem extends System {
    private _titles = this.createEntityQuery([TanksTitle]);
    private _shownTitle: Readonly<TanksTitle> | undefined;
    private _shownMap: InputMap | undefined;
    private _shownConnecting: boolean | undefined;
    private _shownRevision = NO_REVISION;
    private _shownChoice = NO_CHOICE;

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
        const map = this.world.resources.tryGet(InputMap), connecting = isConnectingClient(this.world);
        const progress = tanksProgressOf(this.world), choice = titleChoiceOf(this.world).difficulty;
        if (title === undefined || map === undefined) return;
        if (title === this._shownTitle && map === this._shownMap && connecting === this._shownConnecting && progress.revision === this._shownRevision && choice === this._shownChoice) return;
        this._shownTitle = title;
        this._shownMap = map;
        this._shownConnecting = connecting;
        this._shownRevision = progress.revision;
        this._shownChoice = choice;
        const config = this.world.resources.get(TanksConfig), hud = config.hud, text = hud.title;
        showUiText(this.world, title.logo, text.logoLines.join(LINE_SEPARATOR), text.logoRgb);
        showUiText(this.world, title.hints, formatHudLines(text.hintLines, controlValuesOf(map, hud)).join(LINE_SEPARATOR), hud.dimTextRgb);
        showUiText(this.world, title.status, connecting ? hud.connectingStatus : text.joinHint, hud.dimTextRgb);
        const difficulty = difficultyAt(config, choice), unlocked = isDifficultyUnlocked(config, progress.unlocks, choice);
        showUiText(this.world, title.difficulty, formatHudText(text.difficultyFormat, {difficulty: difficulty.name}), hud.textRgb);
        paintButton(this.world, title.difficulty, unlocked ? TextColor.DEFAULT : TextColor.packedRgb(text.lockedRgb));
        const note = unlocked ? difficulty.description : formatHudText(text.lockedFormat, {hint: difficulty.unlock.hint});
        showUiText(this.world, title.note, note, unlocked ? hud.dimTextRgb : text.lockedRgb);
        showUiText(this.world, title.records, bestRunTextOf(config, progress, difficulty), hud.textRgb);
    }
}
