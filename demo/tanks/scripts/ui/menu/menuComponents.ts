import {Component} from "@jsengine/engine/core";
import {TANKS_CATEGORY} from "../../components";

export const TanksMenuAction = {
    Play: "play",
    Mode: "mode",
    Difficulty: "difficulty",
    Stage: "stage",
    Records: "records",
    Coop: "coop",
    RecordsTable: "recordsTable",
    Stats: "stats",
    CloseStats: "closeStats",
    CloseRecords: "closeRecords",
    ResetProgress: "resetProgress",
    ConfirmReset: "confirmReset",
    CancelReset: "cancelReset",
    Resume: "resume",
    RestartStage: "restartStage",
    Retry: "retry",
    QuitToTitle: "quitToTitle",
    QuitGame: "quitGame",
    Settings: "settings",
    Setting: "setting",
    Fullscreen: "fullscreen",
    Controls: "controls",
    CloseControls: "closeControls",
    ResetSettings: "resetSettings",
    CloseSettings: "closeSettings",
} as const;

export type TanksMenuAction = typeof TanksMenuAction[keyof typeof TanksMenuAction];

export class TanksMenu extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class TanksMenuButton extends Component {
    public static readonly category = TANKS_CATEGORY;

    public action: TanksMenuAction = TanksMenuAction.Play;
}

export class TanksMenuHeading extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class TanksMenuNote extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class TanksMenuHighlight extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class TanksMenuHint extends Component {
    public static readonly category = TANKS_CATEGORY;
}
