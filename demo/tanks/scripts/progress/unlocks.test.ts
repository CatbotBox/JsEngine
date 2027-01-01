import {describe, expect, test} from "@jsengine/engine/testing";
import {DifficultyConfig, TanksConfig, UnlockCondition, UnlockKind} from "../../generated/resources";
import {noUnlocks} from "./saveDocuments";
import {isDifficultyUnlocked, olderSavesDifficultyOf, startingDifficultyOf, survivalConditionMet, unlockConditionMet, unlockedDifficultyUpTo} from "./unlocks";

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
    test("a new save starts on the first difficulty that needs no unlock", () => {
        expect([startingDifficultyOf(configWith(EASY, NORMAL, HARD)), startingDifficultyOf(configWith(HARD, NORMAL))]).toEqual([0, 1]);
    });

    test("finds the difficulty older saves were played on by its name", () => {
        const config = Object.assign(configWith(EASY, NORMAL, HARD), {olderSavesDifficulty: "NORMAL"});
        expect(olderSavesDifficultyOf(config)).toBe(1);
        config.olderSavesDifficulty = "MEDIUM";
        expect(() => olderSavesDifficultyOf(config)).toThrow("olderSavesDifficulty is \"MEDIUM\"");
    });

    test("a locked choice falls back to the hardest unlocked difficulty below it", () => {
        const config = configWith(EASY, NORMAL, HARD), hardUnlocked = {difficulties: new Set(["HARD"])};
        expect([0, 1, 2].map(chosen => unlockedDifficultyUpTo(config, noUnlocks(), chosen))).toEqual([0, 1, 1]);
        expect(unlockedDifficultyUpTo(config, hardUnlocked, 2)).toBe(2);
        expect(unlockedDifficultyUpTo(configWith(HARD, NORMAL), noUnlocks(), 0)).toBe(1);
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
