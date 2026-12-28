import {Component} from "@jsengine/engine/core";
import {MenuButtonComponent} from "@jsengine/engine/ui/gameMenu";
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
    ShowDeviceRecords: "showDeviceRecords",
    ShowOnlineRecords: "showOnlineRecords",
    EnterName: "enterName",
    ResetProgress: "resetProgress",
    ConfirmReset: "confirmReset",
    CancelReset: "cancelReset",
    Resume: "resume",
    RestartStage: "restartStage",
    CopyInvite: "copyInvite",
    Retry: "retry",
    QuitToTitle: "quitToTitle",
    QuitGame: "quitGame",
    Settings: "settings",
    Setting: "setting",
    Controls: "controls",
    CloseControls: "closeControls",
    ResetSettings: "resetSettings",
    CloseSettings: "closeSettings",
} as const;

export type TanksMenuAction = typeof TanksMenuAction[keyof typeof TanksMenuAction];

export class TanksMenuButton extends MenuButtonComponent {
    public static readonly category = TANKS_CATEGORY;

    public action: TanksMenuAction = TanksMenuAction.Play;
}

export class TanksRunLabel extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class TanksQuickPlayRow extends Component {
    public static readonly category = TANKS_CATEGORY;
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
