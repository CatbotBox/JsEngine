import type {World} from "@jsengine/engine/core";
import {useGameSettings} from "@jsengine/engine/gameSettings";
import {saveDataOf} from "@jsengine/engine/saveData";
import {reloadDataAsset, requirePrefab} from "@jsengine/engine/scene";
import {SwarmConfig, SwarmRunOptions} from "../../generated/resources";
import {emptyHighScoreBook} from "./highScores";
import {noLifetimeStats} from "./lifetimeStats";
import {keepRunOptionsUnlocked, swarmProgressOf} from "./progress";
import {HIGH_SCORES_DOCUMENT, noUnlocks, RUN_OPTIONS_DOCUMENT, STATS_DOCUMENT, TIPS_DOCUMENT, UNLOCKS_DOCUMENT} from "./saveDocuments";
import {SETTINGS_PREFAB_FIELD} from "../ui/settings/settingsMenu";
import {SWARM_CONFIG_FILE} from "../session";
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
    progress.unlocks = saveData.load(UNLOCKS_DOCUMENT);
    progress.highScores = saveData.load(HIGH_SCORES_DOCUMENT);
    progress.stats = saveData.load(STATS_DOCUMENT);
    const tips = saveData.load(TIPS_DOCUMENT);
    progress.seenTips = tips.seen;
    progress.hiddenTips = tips.hidden;
    useGameSettings(world, config, requirePrefab(config.menu.settingsPrefab, SETTINGS_PREFAB_FIELD, SWARM_CONFIG_FILE));
    loadSwarmControls(world);
    const options = world.resources.tryGet(SwarmRunOptions);
    if (options !== undefined) applySavedRunOptions(world, config, options);
    forgetTitleCursor(world);
    progress.revision++;
}

function reloadRunOptions(world: World): void {
    const options = world.resources.tryGet(SwarmRunOptions);
    if (options === undefined) return;
    reloadDataAsset(world, options);
    keepRunOptionsUnlocked(world);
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
