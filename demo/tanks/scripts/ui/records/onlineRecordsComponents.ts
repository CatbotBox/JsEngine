import {Component} from "@jsengine/engine/core";
import {TANKS_CATEGORY} from "../../components";
import {TanksRecordsField} from "./recordsComponents";

export const TanksRecordsContent = {
    Device: "device",
    Online: "online",
    OnlineList: "onlineList",
    OnlineMessage: "onlineMessage",
} as const;

export type TanksRecordsContent = typeof TanksRecordsContent[keyof typeof TanksRecordsContent];

export class TanksRecordsPart extends Component {
    public static readonly category = TANKS_CATEGORY;

    public shownFor: TanksRecordsContent = TanksRecordsContent.Device;
}

export class TanksRecordsTabs extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class TanksTeamWidth extends Component {
    public static readonly category = TANKS_CATEGORY;

    public playerWidth = 0;
    public teamWidth = 0;
}

export class TanksOnlineRows extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class TanksOnlineStatus extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class TanksOnlineUnsent extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class TanksOnlineGap extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class TanksOnlineBar extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class TanksOnlineName extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class TanksOnlineCell extends Component {
    public static readonly category = TANKS_CATEGORY;

    public field: TanksRecordsField = TanksRecordsField.Rank;
}
