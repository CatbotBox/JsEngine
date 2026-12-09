import {Component} from "@jsengine/engine/core";
import {componentSchema} from "@jsengine/engine/scene";
import type {Int} from "@jsengine/engine/scene";
import {TanksMode, TanksPhase} from "../../generated/config";
import {TANKS_CATEGORY} from "../components";

export const ModeChoice = {
    Unreported: -1,
    Any: 0,
    Coop: 1,
    Versus: 2,
} as const;

export type ModeChoice = typeof ModeChoice[keyof typeof ModeChoice];

export const NO_DIFFICULTY_CHOICE = -1;

const NO_PRESSES = 0;
const ONE_PLAYER = 1;

export class TanksCrew extends Component {
    public static readonly isInputCommand = true;
    public static readonly schema = componentSchema(TanksCrew, "TanksCrew")
        .integer("modeChoice").replicated()
        .integer("difficulty").replicated()
        .integer("retryPresses").replicated()
        .category(TANKS_CATEGORY)
        .build();

    public modeChoice: Int = ModeChoice.Unreported;
    public difficulty: Int = NO_DIFFICULTY_CHOICE;
    public retryPresses: Int = NO_PRESSES;
    public appliedRetryPresses = NO_PRESSES;
}

export class TanksScoreboard extends Component {
    public static readonly schema = componentSchema(TanksScoreboard, "TanksScoreboard")
        .enum("mode", TanksMode).replicated()
        .enum("phase", TanksPhase).replicated()
        .integer("stage").replicated()
        .integer("difficulty").replicated()
        .integer("score").replicated()
        .integer("kills").replicated()
        .integer("stageKills").replicated()
        .integer("teamSize").replicated()
        .integer("clearPoints").replicated()
        .integer("quickPoints").replicated()
        .category(TANKS_CATEGORY)
        .build();

    public mode: TanksMode = TanksMode.Solo;
    public phase: TanksPhase = TanksPhase.Title;
    public stage: Int = 0;
    public difficulty: Int = 0;
    public score: Int = 0;
    public kills: Int = 0;
    public stageKills: Int = 0;
    public teamSize: Int = ONE_PLAYER;
    public clearPoints: Int = 0;
    public quickPoints: Int = 0;
}
