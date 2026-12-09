import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {TanksConfig, TanksPhase, TanksState} from "../../generated/config";
import {difficultyAt} from "../campaign";
import {isSolo} from "../session";
import {isPlayPhase, isRunOver} from "../flow/runPhases";
import {TanksGameFlowSystem} from "../flow/gameFlowSystem";
import {todayText} from "./calendarDate";
import {recordHighScore, tanksProgressOf, unlockDifficulty} from "./progress";
import {loadTanksProgress} from "./progressLoading";
import {isDifficultyUnlocked, unlockConditionMet} from "./unlocks";

const FIRST_STAGE_NUMBER = 1;

export class TanksProgressSystem extends System {
    private _sawPlay = false;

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
        if (!isSolo(this.world) || state.phase === TanksPhase.Title) {
            this._sawPlay = false;
            progress.newRecord = undefined;
            progress.unlockedThisRun.length = 0;
            return;
        }
        if (isPlayPhase(state.phase) && !this._sawPlay) {
            this._sawPlay = true;
            progress.newRecord = undefined;
            progress.unlockedThisRun.length = 0;
        }
        if (!isRunOver(state.phase) || !this._sawPlay) return;
        this._sawPlay = false;
        const config = this.world.resources.get(TanksConfig), difficulty = difficultyAt(config, state.difficulty).name;
        if (state.phase === TanksPhase.Victory) this.unlockCleared(config, difficulty);
        this.record(state, config, difficulty);
    }

    private unlockCleared(config: TanksConfig, cleared: string): void {
        const unlocks = tanksProgressOf(this.world).unlocks, difficulties = config.difficulties;
        for (let index = 0; index < difficulties.length; index++) {
            if (!isDifficultyUnlocked(config, unlocks, index) && unlockConditionMet(difficulties[index].unlock, cleared)) unlockDifficulty(this.world, difficulties[index].name);
        }
    }

    private record(state: TanksState, config: TanksConfig, difficulty: string): void {
        const records = config.records;
        if (state.score < records.minRecordedScore) return;
        const entry = {score: state.score, stage: state.stage + FIRST_STAGE_NUMBER, kills: state.kills, date: todayText()};
        recordHighScore(this.world, difficulty, entry, records.tableSize);
    }
}
