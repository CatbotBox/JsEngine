import {useGameSettings} from "@jsengine/engine/gameSettings";
import type {World} from "@jsengine/engine/core";
import {saveDataOf} from "@jsengine/engine/saveData";
import {reloadDataAsset, requirePrefab} from "@jsengine/engine/scene";
import {TanksConfig, TanksRun, TanksRunOptions} from "../../generated/resources";
import {forgetTitleCursor} from "../ui/title/titleMenu";
import {noCampaignProgress} from "./campaignProgress";
import {emptyHighScoreTables, trimHighScoreTables} from "./highScores";
import {noLifetimeStats} from "./lifetimeStats";
import {hasPlayedBefore, keepRunOptionsUnlocked, saveRunOptions, tanksProgressOf} from "./progress";
import {CAMPAIGN_DOCUMENT, COOP_HIGH_SCORES_DOCUMENT, COOP_SURVIVAL_HIGH_SCORES_DOCUMENT, HIGH_SCORES_DOCUMENT, noUnlocks, NO_SAVED_DIFFICULTY, RUN_OPTIONS_DOCUMENT, SEEN_BOT_STYLES_DOCUMENT, STATS_DOCUMENT, SURVIVAL_HIGH_SCORES_DOCUMENT, TIPS_DOCUMENT, UNLOCKS_DOCUMENT} from "./saveDocuments";
import {TANKS_CONFIG_FILE} from "../session";
import {SETTINGS_PREFAB_FIELD} from "../ui/settings/settingsMenu";
import {checkUnlockConditions, olderSavesDifficultyOf} from "./unlocks";

const NOT_LISTED = -1;

function applySavedRunOptions(world: World, config: TanksConfig, options: TanksRunOptions): void {
    const saved = saveDataOf(world).load(RUN_OPTIONS_DOCUMENT);
    const difficulty = config.difficulties.findIndex(each => each.name === saved.difficulty);
    if (difficulty !== NOT_LISTED) options.difficulty = difficulty;
    else if (saved.difficulty !== NO_SAVED_DIFFICULTY || hasPlayedBefore(tanksProgressOf(world))) options.difficulty = olderSavesDifficultyOf(config);
    const run = Object.values(TanksRun).find(each => each === saved.run);
    if (run !== undefined) options.run = run;
    keepRunOptionsUnlocked(world);
}

export function loadTanksProgress(world: World): void {
    const config = world.resources.tryGet(TanksConfig);
    if (config === undefined) return;
    checkUnlockConditions(config);
    olderSavesDifficultyOf(config);
    const saveData = saveDataOf(world), progress = tanksProgressOf(world);
    progress.unlocks = saveData.load(UNLOCKS_DOCUMENT);
    progress.campaign = saveData.load(CAMPAIGN_DOCUMENT);
    progress.highScores = trimHighScoreTables(saveData.load(HIGH_SCORES_DOCUMENT), config.records.tableSize);
    progress.coopHighScores = trimHighScoreTables(saveData.load(COOP_HIGH_SCORES_DOCUMENT), config.records.tableSize);
    progress.survivalHighScores = trimHighScoreTables(saveData.load(SURVIVAL_HIGH_SCORES_DOCUMENT), config.records.tableSize);
    progress.coopSurvivalHighScores = trimHighScoreTables(saveData.load(COOP_SURVIVAL_HIGH_SCORES_DOCUMENT), config.records.tableSize);
    progress.seenTips = saveData.load(TIPS_DOCUMENT).seen;
    progress.seenBotStyles = saveData.load(SEEN_BOT_STYLES_DOCUMENT).styles;
    progress.stats = saveData.load(STATS_DOCUMENT);
    useGameSettings(world, config, requirePrefab(config.menu.settingsPrefab, SETTINGS_PREFAB_FIELD, TANKS_CONFIG_FILE));
    const options = world.resources.tryGet(TanksRunOptions);
    if (options !== undefined) applySavedRunOptions(world, config, options);
    forgetTitleCursor(world);
    progress.revision++;
}

function reloadRunOptions(world: World): void {
    const options = world.resources.tryGet(TanksRunOptions);
    if (options === undefined) return;
    reloadDataAsset(world, options);
    keepRunOptionsUnlocked(world);
}

export function resetTanksProgress(world: World): void {
    const saveData = saveDataOf(world), progress = tanksProgressOf(world);
    saveData.remove(UNLOCKS_DOCUMENT);
    saveData.remove(CAMPAIGN_DOCUMENT);
    saveData.remove(HIGH_SCORES_DOCUMENT);
    saveData.remove(COOP_HIGH_SCORES_DOCUMENT);
    saveData.remove(SURVIVAL_HIGH_SCORES_DOCUMENT);
    saveData.remove(COOP_SURVIVAL_HIGH_SCORES_DOCUMENT);
    saveData.remove(SEEN_BOT_STYLES_DOCUMENT);
    saveData.remove(STATS_DOCUMENT);
    progress.unlocks = noUnlocks();
    progress.campaign = noCampaignProgress();
    progress.highScores = emptyHighScoreTables();
    progress.coopHighScores = emptyHighScoreTables();
    progress.survivalHighScores = emptyHighScoreTables();
    progress.coopSurvivalHighScores = emptyHighScoreTables();
    progress.seenBotStyles = new Set();
    progress.stats = noLifetimeStats();
    progress.newRecord = undefined;
    progress.unlockedThisRun.length = 0;
    progress.revision++;
    reloadRunOptions(world);
    saveRunOptions(world);
    forgetTitleCursor(world);
}
