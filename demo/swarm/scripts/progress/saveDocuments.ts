import {SAVED_FLAG, SAVED_TEXT, savedDocument, savedMap, savedOr, savedRecord, savedSet} from "@jsengine/engine/saveData";
import type {SavedIn} from "@jsengine/engine/saveData";
import {ControlDevice} from "../input/controls/controlCodes";
import {emptyHighScoreBook, HIGH_SCORE_BOOK} from "./highScores";
import {LIFETIME_STATS, noLifetimeStats} from "./lifetimeStats";

const NAMES = savedSet(SAVED_TEXT);
const CODES = savedMap(SAVED_TEXT);
const UNLOCKS = savedRecord({ships: NAMES, difficulties: NAMES, medals: savedOr(NAMES, () => new Set())});

export type SwarmUnlocks = Readonly<SavedIn<typeof UNLOCKS>>;

export type SavedControls = Readonly<Record<ControlDevice, ReadonlyMap<string, string>>>;

export function noUnlocks(): SwarmUnlocks {
    return {ships: new Set(), difficulties: new Set(), medals: new Set()};
}

export const UNLOCKS_DOCUMENT = savedDocument("unlocks", UNLOCKS, noUnlocks);
export const HIGH_SCORES_DOCUMENT = savedDocument("highScores", HIGH_SCORE_BOOK, emptyHighScoreBook);
export const STATS_DOCUMENT = savedDocument("stats", LIFETIME_STATS, noLifetimeStats);
export const RUN_OPTIONS_DOCUMENT = savedDocument("runOptions", savedRecord({ship: SAVED_TEXT, difficulty: SAVED_TEXT}), () => ({ship: "", difficulty: ""}));
export const TIPS_DOCUMENT = savedDocument("tips", savedRecord({seen: SAVED_FLAG, hidden: savedOr(NAMES, () => new Set<string>())}), () => ({seen: false, hidden: new Set<string>()}));
export const CONTROLS_DOCUMENT = savedDocument<SavedControls>("controls", savedRecord({[ControlDevice.Key]: CODES, [ControlDevice.Pad]: CODES}), () => ({[ControlDevice.Key]: new Map(), [ControlDevice.Pad]: new Map()}));
