import type {BlueprintReplayNote} from "../../project/blueprintReportApi";

export const REPLAY_BADGES: Readonly<Record<BlueprintReplayNote, string>> = {
    skipped: "no replay",
    spawnsGhost: "ghost",
};

export const REPLAY_TEXTS: Readonly<Record<BlueprintReplayNote, string>> = {
    skipped: "Skipped while a predicted tick is replayed",
    spawnsGhost: "Spawns a predicted ghost; nothing is spawned while replaying",
};

const BADGE_SEPARATOR = " ";

export function headerTextOf(title: string, replayOrNone: BlueprintReplayNote | undefined): string {
    return replayOrNone === undefined ? title : title + BADGE_SEPARATOR + REPLAY_BADGES[replayOrNone];
}
