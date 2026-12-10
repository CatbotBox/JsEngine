import {INCLUDING_DISABLED, Unchanged} from "@jsengine/engine/core";
import type {EntityQuery} from "@jsengine/engine/core";
import {GhostOwner} from "@jsengine/engine/network";
import {ModeChoice, NO_DIFFICULTY_CHOICE, TanksCrew} from "./onlineComponents";

export interface CrewChoice {
    modeChoice: number;
    difficulty: number;
    waitingForReports: boolean;
}

const NO_CONNECTION = Number.POSITIVE_INFINITY;
const CHOICE_ROWS = {read: {crew: TanksCrew, owner: GhostOwner}};
const RETRY_ROWS = {write: {crew: TanksCrew}};

function statesMode(modeChoice: number): boolean {
    return modeChoice === ModeChoice.Coop || modeChoice === ModeChoice.Versus || modeChoice === ModeChoice.Survival;
}

export class CrewChoices {
    private readonly _choice: CrewChoice = {modeChoice: ModeChoice.Unreported, difficulty: NO_DIFFICULTY_CHOICE, waitingForReports: false};
    private _chooser = NO_CONNECTION;
    private _chooserStatesMode = false;
    private _retried = false;

    public constructor(private readonly crews: EntityQuery<[typeof TanksCrew, typeof GhostOwner]>) {
    }

    public teamChoice(): Readonly<CrewChoice> {
        const choice = this._choice;
        this._chooser = NO_CONNECTION;
        this._chooserStatesMode = false;
        choice.modeChoice = ModeChoice.Any;
        choice.difficulty = NO_DIFFICULTY_CHOICE;
        choice.waitingForReports = false;
        this.crews.stream(CHOICE_ROWS, INCLUDING_DISABLED).consume(({crew, owner}) => {
            if (crew.modeChoice === ModeChoice.Unreported) choice.waitingForReports = true;
            const states = statesMode(crew.modeChoice);
            if (this._chooserStatesMode && !states) return;
            if (states === this._chooserStatesMode && owner.connectionId >= this._chooser) return;
            this._chooser = owner.connectionId;
            this._chooserStatesMode = states;
            choice.modeChoice = crew.modeChoice;
            choice.difficulty = crew.difficulty;
        });
        if (this._chooser === NO_CONNECTION) choice.waitingForReports = true;
        return choice;
    }

    public takeRetryPress(): boolean {
        this._retried = false;
        this.crews.stream(RETRY_ROWS, INCLUDING_DISABLED).consume(({crew}) => {
            if (crew.retryPresses === crew.appliedRetryPresses) return Unchanged;
            crew.appliedRetryPresses = crew.retryPresses;
            this._retried = true;
            return undefined;
        });
        return this._retried;
    }
}
