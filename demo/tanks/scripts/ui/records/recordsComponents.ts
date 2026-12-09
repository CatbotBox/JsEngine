import {Component} from "@jsengine/engine/core";
import {TANKS_CATEGORY} from "../../components";

export const TanksRecordsField = {
    Rank: "rank",
    Score: "score",
    Stage: "stage",
    Kills: "kills",
    Date: "date",
} as const;

export type TanksRecordsField = typeof TanksRecordsField[keyof typeof TanksRecordsField];

export class TanksRecordsDifficulty extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class TanksRecordsColumn extends Component {
    public static readonly category = TANKS_CATEGORY;

    public field: TanksRecordsField = TanksRecordsField.Rank;
}
