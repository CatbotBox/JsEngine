import {SAVED_FLAG, SAVED_TEXT, savedDocument, savedOr, savedRecord, savedSet} from "@jsengine/engine/saveData";
import type {SavedIn} from "@jsengine/engine/saveData";
import {CAMPAIGN, noCampaignProgress} from "./campaignProgress";
import {emptyHighScoreTables, HIGH_SCORE_TABLES} from "./highScores";
import {LIFETIME_STATS, noLifetimeStats} from "./lifetimeStats";

const NO_RUN = "";
export const NO_SAVED_DIFFICULTY = "";
const NAMES = savedSet(SAVED_TEXT);
const UNLOCKS = savedRecord({difficulties: NAMES});

export type TanksUnlocks = Readonly<SavedIn<typeof UNLOCKS>>;

export function noUnlocks(): TanksUnlocks {
    return {difficulties: new Set()};
}

export const UNLOCKS_DOCUMENT = savedDocument("unlocks", UNLOCKS, noUnlocks);
export const CAMPAIGN_DOCUMENT = savedDocument("campaign", CAMPAIGN, noCampaignProgress);
export const HIGH_SCORES_DOCUMENT = savedDocument("highScores", HIGH_SCORE_TABLES, emptyHighScoreTables);
export const COOP_HIGH_SCORES_DOCUMENT = savedDocument("coopHighScores", HIGH_SCORE_TABLES, emptyHighScoreTables);
export const SURVIVAL_HIGH_SCORES_DOCUMENT = savedDocument("survivalHighScores", HIGH_SCORE_TABLES, emptyHighScoreTables);
export const COOP_SURVIVAL_HIGH_SCORES_DOCUMENT = savedDocument("coopSurvivalHighScores", HIGH_SCORE_TABLES, emptyHighScoreTables);
export const RUN_OPTIONS_DOCUMENT = savedDocument("runOptions", savedRecord({difficulty: SAVED_TEXT, run: savedOr(SAVED_TEXT, () => NO_RUN)}), () => ({difficulty: NO_SAVED_DIFFICULTY, run: NO_RUN}));
export const TIPS_DOCUMENT = savedDocument("tips", savedRecord({seen: SAVED_FLAG}), () => ({seen: false}));
export const SEEN_BOT_STYLES_DOCUMENT = savedDocument("seenBotStyles", savedRecord({styles: NAMES}), () => ({styles: new Set<string>()}));
export const STATS_DOCUMENT = savedDocument("stats", LIFETIME_STATS, noLifetimeStats);
