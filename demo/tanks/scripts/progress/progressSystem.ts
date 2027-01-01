import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {todayText} from "@jsengine/engine/saveData";
import {TanksConfig, TanksPhase, TanksState} from "../../generated/resources";
import type {UnlockCondition} from "../../generated/resources";
import {waveNumberOf} from "../survival/survivalWaves";
import {difficultyAt, stageAt} from "../campaign";
import {isCoop, isSolo, playsCampaign} from "../session";
import {isPlayPhase, isRunOver} from "../flow/runPhases";
import {TanksCrew} from "../online/onlineComponents";
import {TanksGameFlowSystem} from "../flow/gameFlowSystem";
import {isInMatch, isSoloTable, loadTeamResult, sendSoloScore, SoloRunWatch} from "./onlineScores";
import {earnStageStars, forgetRunResults, reachStage, recordHighScore, RecordTable, saveRunOptions, tanksProgressOf, unlockDifficulty} from "./progress";
import {loadTanksProgress} from "./progressLoading";
import {clearedStageStarsOf} from "./stageStars";
import {isDifficultyUnlocked, survivalConditionMet, unlockConditionMet} from "./unlocks";

const FIRST_STAGE_NUMBER = 1;
const FEWEST_TEAM_PLAYERS = 2;

export class TanksProgressSystem extends System {
    private _crews = this.createEntityQuery([TanksCrew]);
    private readonly _soloRun = new SoloRunWatch();
    private _sawPlay = false;
    private _starsCounted = false;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TanksGameFlowSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksState);
        this.requireResourceForUpdate(TanksConfig);
        loadTanksProgress(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(TanksState), progress = tanksProgressOf(this.world);
        this._soloRun.follow(this.world, state);
        if (!playsCampaign(this.world) || state.phase === TanksPhase.Title) {
            this._sawPlay = false;
            forgetRunResults(progress);
            return;
        }
        if (isPlayPhase(state.phase) && !this._sawPlay) {
            this._sawPlay = true;
            forgetRunResults(progress);
        }
        if (!state.survival && isSolo(this.world)) this.followStage(state);
        if (!isRunOver(state.phase) || !this._sawPlay) return;
        this._sawPlay = false;
        const config = this.world.resources.get(TanksConfig), difficulty = difficultyAt(config, state.difficulty).name, coop = isCoop(this.world);
        if (state.survival) {
            const reachedWave = waveNumberOf(state.wave);
            if (!coop) this.unlockWhere(config, condition => survivalConditionMet(condition, difficulty, reachedWave));
            this.record(state, config, difficulty, coop ? RecordTable.CoopSurvival : RecordTable.Survival, reachedWave);
            return;
        }
        if (state.phase === TanksPhase.Victory && !coop) this.unlockWhere(config, condition => unlockConditionMet(condition, difficulty));
        this.record(state, config, difficulty, coop ? RecordTable.Coop : RecordTable.Solo, state.stage + FIRST_STAGE_NUMBER);
    }

    private followStage(state: TanksState): void {
        const config = this.world.resources.get(TanksConfig), difficulty = difficultyAt(config, state.difficulty).name, cleared = state.phase === TanksPhase.StageClear;
        if (state.phase === TanksPhase.Playing) reachStage(this.world, difficulty, state.stage + FIRST_STAGE_NUMBER);
        if (cleared && !this._starsCounted) earnStageStars(this.world, difficulty, state.stage, clearedStageStarsOf(stageAt(config, state.stage), state.stageTimeMs, state.stageDeaths));
        this._starsCounted = cleared;
    }

    private unlockWhere(config: TanksConfig, met: (condition: Readonly<UnlockCondition>) => boolean): void {
        const unlocks = tanksProgressOf(this.world).unlocks, difficulties = config.difficulties;
        for (let index = 0; index < difficulties.length; index++) {
            if (!isDifficultyUnlocked(config, unlocks, index) && met(difficulties[index].unlock)) unlockDifficulty(this.world, difficulties[index].name);
        }
    }

    private record(state: TanksState, config: TanksConfig, difficulty: string, table: RecordTable, reached: number): void {
        const records = config.records;
        if (state.score < records.minRecordedScore) return;
        const entry = {score: state.score, stage: reached, kills: state.kills, date: todayText(this.world)};
        saveRunOptions(this.world);
        recordHighScore(this.world, table, difficulty, entry, records.tableSize);
        if (this._soloRun.counts && isSoloTable(table)) sendSoloScore(this.world, table, difficulty, entry);
        if (this.isInTeam()) loadTeamResult(this.world, table, difficulty);
    }

    private isInTeam(): boolean {
        return isInMatch(this.world) && this._crews.entityCountIncludingDisabled() >= FEWEST_TEAM_PLAYERS;
    }
}
