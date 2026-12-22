import type {World} from "@jsengine/engine/core";
import {DataAssets, dataAssetPathOf} from "@jsengine/engine/scene";
import {SwarmConfig, SwarmRunOptions} from "../../generated/config";
import {emptyHighScoreBook} from "./highScores";
import {noLifetimeStats} from "./lifetimeStats";
import {keepRunOptionsUnlocked, saveDataOf, swarmProgressOf} from "./progress";
import {HIGH_SCORES_DOCUMENT, noUnlocks, RUN_OPTIONS_DOCUMENT, SETTINGS_DOCUMENT, STATS_DOCUMENT, TIPS_DOCUMENT, UNLOCKS_DOCUMENT} from "./saveDocuments";
import {applySavedSettings, runSettingsOf} from "../ui/settings/savedSettings";
import {loadSwarmControls} from "../input/controls/swarmControls";
import {forgetTitleCursor} from "../ui/title/titleMenu";
import {checkUnlockConditions} from "./unlocks";

const NOT_LISTED = -1;

function applySavedRunOptions(world: World, config: SwarmConfig, options: SwarmRunOptions): void {
    const saved = saveDataOf(world).load(RUN_OPTIONS_DOCUMENT);
    const ship = config.shipModels.findIndex(model => model.name === saved.ship);
    const difficulty = config.difficulties.findIndex(each => each.name === saved.difficulty);
    if (ship !== NOT_LISTED) options.ship = ship;
    if (difficulty !== NOT_LISTED) options.difficulty = difficulty;
    keepRunOptionsUnlocked(world);
}

export function loadSwarmProgress(world: World): void {
    const config = world.resources.tryGet(SwarmConfig);
    if (config === undefined) return;
    checkUnlockConditions(config);
    const saveData = saveDataOf(world), progress = swarmProgressOf(world);
    progress.shippedRunSettings = runSettingsOf(config);
    progress.unlocks = saveData.load(UNLOCKS_DOCUMENT);
    progress.highScores = saveData.load(HIGH_SCORES_DOCUMENT);
    progress.stats = saveData.load(STATS_DOCUMENT);
    progress.settings = saveData.load(SETTINGS_DOCUMENT);
    progress.seenTips = saveData.load(TIPS_DOCUMENT).seen;
    applySavedSettings(world);
    loadSwarmControls(world);
    const options = world.resources.tryGet(SwarmRunOptions);
    if (options !== undefined) applySavedRunOptions(world, config, options);
    forgetTitleCursor(world);
    progress.revision++;
}

function reloadRunOptions(world: World): void {
    const options = world.resources.tryGet(SwarmRunOptions);
    const path = options === undefined ? undefined : dataAssetPathOf(options);
    if (path !== undefined) world.resources.get(DataAssets).reload(path);
    if (options !== undefined) keepRunOptionsUnlocked(world);
}

export function resetSwarmProgress(world: World): void {
    const saveData = saveDataOf(world), progress = swarmProgressOf(world);
    saveData.remove(UNLOCKS_DOCUMENT);
    saveData.remove(HIGH_SCORES_DOCUMENT);
    saveData.remove(STATS_DOCUMENT);
    saveData.remove(RUN_OPTIONS_DOCUMENT);
    progress.unlocks = noUnlocks();
    progress.highScores = emptyHighScoreBook();
    progress.stats = noLifetimeStats();
    progress.newHighScore = undefined;
    progress.notices.length = 0;
    progress.revision++;
    reloadRunOptions(world);
    forgetTitleCursor(world);
}
