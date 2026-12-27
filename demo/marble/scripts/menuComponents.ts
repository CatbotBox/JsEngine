import {Component} from "@jsengine/engine/core";
import type {Int} from "@jsengine/engine/scene";
import {MenuButtonComponent} from "@jsengine/engine/ui/gameMenu";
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
    ShowTipsAgain: "showTipsAgain",
    CloseSettings: "closeSettings",
    ConfirmReset: "confirmReset",
    CancelReset: "cancelReset",
    OpenRecords: "openRecords",
    OpenStats: "openStats",
    PreviousPage: "previousPage",
    NextPage: "nextPage",
    ClosePanel: "closePanel",
    OpenMarathons: "openMarathons",
    StartMarathon: "startMarathon",
    ContinueMarathon: "continueMarathon",
    RestartMarathon: "restartMarathon",
    ConfirmAbandon: "confirmAbandon",
    CancelAbandon: "cancelAbandon",
    Play: "play",
    OpenLevels: "openLevels",
    CloseLevels: "closeLevels",
    OpenEnding: "openEnding",
    CloseEnding: "closeEnding",
    ShowDeviceRecords: "showDeviceRecords",
    ShowOnlineRecords: "showOnlineRecords",
    EnterName: "enterName",
} as const;

export type MarbleMenuAction = typeof MarbleMenuAction[keyof typeof MarbleMenuAction];

export const ResultLine = {
    Level: "level",
    Run: "run",
    Time: "time",
    Falls: "falls",
    Gems: "gems",
    Best: "best",
    Medal: "medal",
    NextMedal: "nextMedal",
    Record: "record",
    Rank: "rank",
    Cleared: "cleared",
    BestTotal: "bestTotal",
    Online: "online",
} as const;

export type ResultLine = typeof ResultLine[keyof typeof ResultLine];

export const LevelColumn = {
    BestTime: "bestTime",
    FewestFalls: "fewestFalls",
    Gems: "gems",
    BestMedal: "bestMedal",
} as const;

export type LevelColumn = typeof LevelColumn[keyof typeof LevelColumn];

export const RecordColumn = {
    Time: "time",
    Falls: "falls",
    Gems: "gems",
    Date: "date",
} as const;

export type RecordColumn = typeof RecordColumn[keyof typeof RecordColumn];

export const RecordsView = {
    Device: "device",
    Online: "online",
} as const;

export type RecordsView = typeof RecordsView[keyof typeof RecordsView];

export const OnlineRecordColumn = {
    Gap: "gap",
    Place: "place",
    Name: "name",
    Time: "time",
    Falls: "falls",
    Gems: "gems",
} as const;

export type OnlineRecordColumn = typeof OnlineRecordColumn[keyof typeof OnlineRecordColumn];

export const StatsLine = {
    PlayTime: "playTime",
    Falls: "falls",
    LevelsCleared: "levelsCleared",
    Medals: "medals",
    Gems: "gems",
    Marathons: "marathons",
    Runs: "runs",
} as const;

export type StatsLine = typeof StatsLine[keyof typeof StatsLine];

export const MarathonLine = {
    LevelDone: "levelDone",
    LevelRun: "levelRun",
    LevelRecord: "levelRecord",
    Total: "total",
    BestSplit: "bestSplit",
    Next: "next",
    Finished: "finished",
    Gems: "gems",
    Medal: "medal",
    NextMedal: "nextMedal",
    Record: "record",
    Online: "online",
} as const;

export type MarathonLine = typeof MarathonLine[keyof typeof MarathonLine];

export const MarathonColumn = {
    Name: "name",
    Levels: "levels",
    BestTime: "bestTime",
    BestMedal: "bestMedal",
    Lock: "lock",
} as const;

export type MarathonColumn = typeof MarathonColumn[keyof typeof MarathonColumn];

export const EndingLine = {
    Cleared: "cleared",
    Gold: "gold",
    Silver: "silver",
    Bronze: "bronze",
    BestTotal: "bestTotal",
    Gems: "gems",
    Falls: "falls",
    PlayTime: "playTime",
    Left: "left",
} as const;

export type EndingLine = typeof EndingLine[keyof typeof EndingLine];

export class MarbleMenuButton extends MenuButtonComponent {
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

export const TitlePage = {
    Front: "front",
    Levels: "levels",
} as const;

export type TitlePage = typeof TitlePage[keyof typeof TitlePage];

export class ResultEmblem extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export const NO_PROGRESS_SHOWN = -1;
export const NO_SET_CHOSEN = -1;

export class LevelSelect extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public shownProgressRevision: Int = NO_PROGRESS_SHOWN;
    public setIndex: Int = NO_SET_CHOSEN;
    public shownSetIndex: Int = NO_SET_CHOSEN;
    public page: TitlePage = TitlePage.Front;
    public pageChosen = false;
}

export class TitlePageBody extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public page: TitlePage = TitlePage.Front;
}

export class LevelSlot extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public slot: Int = 0;
}

export class LevelSetHeading extends Component {
    public static readonly category = MARBLE_CATEGORY;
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

export class FrontDetailText extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class RecordsHeading extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class RecordCell extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public place: Int = 0;
    public column: RecordColumn = RecordColumn.Time;
}

export class RecordsTab extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public view: RecordsView = RecordsView.Device;
    public shown = false;
}

export class RecordsTabRow extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class RecordsViewPart extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public view: RecordsView = RecordsView.Device;
}

export class OnlineRecordsTable extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class OnlineRecordBar extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class OnlineRecordCell extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public column: OnlineRecordColumn = OnlineRecordColumn.Place;
}

export class OnlineListPart extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public whenEmpty = false;
}

export class OnlineRecordsStatus extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class UnsentRecordText extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class StatsValue extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public line: StatsLine = StatsLine.PlayTime;
}

export class MarathonText extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public line: MarathonLine = MarathonLine.LevelDone;
}

export class MarathonTable extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class MarathonCell extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public setIndex: Int = 0;
    public column: MarathonColumn = MarathonColumn.Name;
}

export class MarathonChoiceDetail extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class EndingPanel extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class EndingText extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public line: EndingLine = EndingLine.Cleared;
}

export class MarathonStatusText extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class ShownWhenComplete extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class HiddenDuringAttract extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class ShownDuringAttract extends Component {
    public static readonly category = MARBLE_CATEGORY;
}
