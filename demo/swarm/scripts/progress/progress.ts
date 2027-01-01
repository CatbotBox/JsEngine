import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import type {LeaderboardKey} from "@jsengine/engine/leaderboards";
import {NOT_RANKED, saveDataOf} from "@jsengine/engine/saveData";
import {SwarmConfig, SwarmRunOptions} from "../../generated/resources";
import {addHighScore, emptyHighScoreBook} from "./highScores";
import type {HighScoreBook, HighScoreEntry, HighScoreMode} from "./highScores";
import {noLifetimeStats} from "./lifetimeStats";
import type {LifetimeStats} from "./lifetimeStats";
import {HIGH_SCORES_DOCUMENT, noUnlocks, RUN_OPTIONS_DOCUMENT, TIPS_DOCUMENT, UNLOCKS_DOCUMENT} from "./saveDocuments";
import type {SwarmUnlocks} from "./saveDocuments";
import {firstUnlockedDifficulty, firstUnlockedShip, isDifficultyUnlocked, isShipUnlocked} from "./unlocks";

export const UnlockedOption = {
    Ship: "ship",
    Difficulty: "difficulty",
    Medal: "medal",
} as const;

export type UnlockedOption = typeof UnlockedOption[keyof typeof UnlockedOption];

const NO_TIPS: ReadonlySet<string> = new Set();

const UNLOCK_LISTS = {
    [UnlockedOption.Ship]: "ships",
    [UnlockedOption.Difficulty]: "difficulties",
    [UnlockedOption.Medal]: "medals",
} as const satisfies Readonly<Record<UnlockedOption, keyof SwarmUnlocks>>;

export interface UnlockNotice {
    readonly option: UnlockedOption;
    readonly name: string;
}

export interface NewHighScore {
    readonly mode: HighScoreMode;
    readonly difficulty: string;
    readonly rank: number;
}

export class SwarmProgress extends Resource {
    public unlocks: SwarmUnlocks = noUnlocks();
    public highScores: HighScoreBook = emptyHighScoreBook();
    public stats: LifetimeStats = noLifetimeStats();
    public seenTips = false;
    public hiddenTips = NO_TIPS;
    public newHighScore: NewHighScore | undefined = undefined;
    public runBoard: LeaderboardKey | undefined = undefined;
    public readonly notices: UnlockNotice[] = [];
    public revision = 0;
}

export function swarmProgressOf(world: World): SwarmProgress {
    return world.resources.getOrCreate(SwarmProgress);
}

export function unlockedNames(unlocks: SwarmUnlocks, option: UnlockedOption): Set<string> {
    return unlocks[UNLOCK_LISTS[option]];
}

export function unlockOption(world: World, option: UnlockedOption, name: string): boolean {
    const progress = swarmProgressOf(world);
    const names = unlockedNames(progress.unlocks, option);
    if (names.has(name)) return false;
    names.add(name);
    progress.revision++;
    saveDataOf(world).save(UNLOCKS_DOCUMENT, progress.unlocks);
    return true;
}

export function recordHighScore(world: World, mode: HighScoreMode, difficulty: string, entry: HighScoreEntry, tableSize: number): number {
    const progress = swarmProgressOf(world);
    const rank = addHighScore(progress.highScores, mode, difficulty, entry, tableSize);
    if (rank === NOT_RANKED) return rank;
    progress.newHighScore = {mode, difficulty, rank};
    progress.revision++;
    saveDataOf(world).save(HIGH_SCORES_DOCUMENT, progress.highScores);
    return rank;
}

export function isTipUnseen(world: World, tip: string): boolean {
    const {seenTips, hiddenTips} = swarmProgressOf(world);
    return !seenTips || hiddenTips.has(tip);
}

export function markTipsSeen(world: World, exceptHidden = NO_TIPS): void {
    const progress = swarmProgressOf(world);
    if (progress.seenTips && exceptHidden.size === progress.hiddenTips.size) return;
    progress.seenTips = true;
    progress.hiddenTips = exceptHidden;
    saveDataOf(world).save(TIPS_DOCUMENT, {seen: true, hidden: new Set(exceptHidden)});
}

export function saveRunOptions(world: World): void {
    const config = world.resources.get(SwarmConfig), options = world.resources.get(SwarmRunOptions);
    const ship = config.shipModels[options.ship], difficulty = config.difficulties[options.difficulty];
    if (ship !== undefined && difficulty !== undefined) saveDataOf(world).save(RUN_OPTIONS_DOCUMENT, {ship: ship.name, difficulty: difficulty.name});
}

export function keepRunOptionsUnlocked(world: World): void {
    const config = world.resources.get(SwarmConfig), options = world.resources.tryGet(SwarmRunOptions), unlocks = swarmProgressOf(world).unlocks;
    if (options === undefined) return;
    if (!isShipUnlocked(config, unlocks, options.ship)) options.ship = firstUnlockedShip(config);
    if (!isDifficultyUnlocked(config, unlocks, options.difficulty)) options.difficulty = firstUnlockedDifficulty(config);
}
