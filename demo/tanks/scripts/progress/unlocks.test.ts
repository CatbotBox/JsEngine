import {describe, expect, test} from "@jsengine/engine/testing";
import {DifficultyConfig, TanksConfig, UnlockCondition, UnlockKind} from "../../generated/config";
import {noUnlocks} from "./saveDocuments";
import {isDifficultyUnlocked, startingDifficultyOf, survivalConditionMet, unlockConditionMet} from "./unlocks";

function difficulty(name: string, kind: UnlockKind, clearedFirst: string): DifficultyConfig {
    return Object.assign(new DifficultyConfig(), {name, unlock: Object.assign(new UnlockCondition(), {kind, difficulty: clearedFirst})});
}

function configWith(...difficulties: DifficultyConfig[]): TanksConfig {
    return Object.assign(new TanksConfig(), {difficulties});
}

const EASY = difficulty("EASY", UnlockKind.Unlocked, "");
const NORMAL = difficulty("NORMAL", UnlockKind.Unlocked, "");
const HARD = difficulty("HARD", UnlockKind.ClearCampaign, "NORMAL");
const UNLOCK_WAVE = 10;
HARD.unlock.reachWave = UNLOCK_WAVE;

describe("difficulty unlocks", () => {
    test("a new save starts on the hardest difficulty that needs no unlock", () => {
        expect([startingDifficultyOf(configWith(EASY, NORMAL, HARD)), startingDifficultyOf(configWith(NORMAL, HARD))]).toEqual([1, 0]);
    });

    test("refuses a config with every difficulty locked", () => {
        expect(() => startingDifficultyOf(configWith(HARD))).toThrow("start at least one unlocked");
    });

    test("EASY and NORMAL are open from the start and HARD is not", () => {
        const config = configWith(EASY, NORMAL, HARD);
        expect(config.difficulties.map((_, index) => isDifficultyUnlocked(config, noUnlocks(), index))).toEqual([true, true, false]);
    });

    test("only clearing NORMAL opens HARD", () => {
        expect(["EASY", "NORMAL"].map(cleared => unlockConditionMet(HARD.unlock, cleared))).toEqual([false, true]);
    });

    test("only surviving on NORMAL opens HARD", () => {
        expect(["EASY", "NORMAL"].map(survived => survivalConditionMet(HARD.unlock, survived, UNLOCK_WAVE))).toEqual([false, true]);
    });
});
