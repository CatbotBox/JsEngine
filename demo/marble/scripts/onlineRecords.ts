import type {World} from "@jsengine/engine/core";
import {leaderboardsOf} from "@jsengine/engine/leaderboards";
import type {LeaderboardKey} from "@jsengine/engine/leaderboards";
import {openNameMenu} from "@jsengine/engine/leaderboards/menu";
import {requirePrefab} from "@jsengine/engine/scene";
import {MarbleConfig} from "../generated/resources";
import type {MarbleLevel, MarbleMarathon, MarbleState} from "../generated/resources";
import {LEVEL_NUMBER_OFFSET} from "./levels";
import {EVERY_SET} from "./marathonCourses";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";

const NAME_MENU_PREFAB_FIELD = "MarbleConfig.nameMenuPrefab";
const LEVEL_GROUP = "level";
const MARATHON_GROUP = "marathon";
const WORLD_BOARD_PREFIX = "world-";
const FULL_MARATHON_BOARD = "full";

export function levelBoard(level: Readonly<Pick<MarbleLevel, "id">>): LeaderboardKey {
    return {group: LEVEL_GROUP, board: level.id};
}

export function marathonBoard(setIndex: number): LeaderboardKey {
    return {group: MARATHON_GROUP, board: setIndex === EVERY_SET ? FULL_MARATHON_BOARD : WORLD_BOARD_PREFIX + (setIndex + LEVEL_NUMBER_OFFSET)};
}

export function sendLevelResult(world: World, config: MarbleConfig, {levelIndex, elapsedMs, falls, gems}: MarbleState): void {
    const level = config.levels[levelIndex];
    if (level !== undefined) leaderboardsOf(world).submit(levelBoard(level), Math.round(elapsedMs), {falls, gems});
}

export function sendMarathonResult(world: World, {setIndex, finishedMs, finishedFalls, finishedGems}: MarbleMarathon): void {
    leaderboardsOf(world).submit(marathonBoard(setIndex), Math.round(finishedMs), {falls: finishedFalls, gems: finishedGems});
}

export function openMarbleNameMenu(world: World): void {
    openNameMenu(world, requirePrefab(world.resources.get(MarbleConfig).nameMenuPrefab, NAME_MENU_PREFAB_FIELD, MARBLE_CONFIG_FILE));
}
