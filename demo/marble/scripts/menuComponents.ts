import {Component} from "@jsengine/engine/core";
import type {Int} from "@jsengine/engine/scene";
import {MARBLE_CATEGORY} from "./components";

export const MarbleMenuAction = {
    Resume: "resume",
    RestartLevel: "restartLevel",
    NextLevel: "nextLevel",
    LevelSelect: "levelSelect",
    QuitGame: "quitGame",
    StartLevel: "startLevel",
    OpenSettings: "openSettings",
    AdjustSetting: "adjustSetting",
    ResetProgress: "resetProgress",
    CloseSettings: "closeSettings",
    ConfirmReset: "confirmReset",
    CancelReset: "cancelReset",
} as const;

export type MarbleMenuAction = typeof MarbleMenuAction[keyof typeof MarbleMenuAction];

export const ResultLine = {
    Level: "level",
    Run: "run",
    Gems: "gems",
    Ghost: "ghost",
    Medal: "medal",
    NextMedal: "nextMedal",
    Record: "record",
    Rank: "rank",
    Cleared: "cleared",
    BestTotal: "bestTotal",
} as const;

export type ResultLine = typeof ResultLine[keyof typeof ResultLine];

export const LevelColumn = {
    BestTime: "bestTime",
    FewestFalls: "fewestFalls",
    Gems: "gems",
    BestMedal: "bestMedal",
} as const;

export type LevelColumn = typeof LevelColumn[keyof typeof LevelColumn];

export class MarbleMenuButton extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public action: MarbleMenuAction = MarbleMenuAction.Resume;
    public levelIndex: Int = 0;
}

export class PauseMenu extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class ResultsPanel extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class ResultText extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public line: ResultLine = ResultLine.Level;
}

export const NO_PROGRESS_SHOWN = -1;

export class LevelSelect extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public shownProgressRevision: Int = NO_PROGRESS_SHOWN;
    public focusPlaced = false;
}

export class LevelCell extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public levelIndex: Int = 0;
    public column: LevelColumn = LevelColumn.BestTime;
}

export class GemTotalText extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class LevelDetailText extends Component {
    public static readonly category = MARBLE_CATEGORY;
}
