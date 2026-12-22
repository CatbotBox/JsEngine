import {describe, expect, test} from "@jsengine/engine/testing";
import {TanksMenuAction} from "./menuComponents";
import {choiceSoundOf, MenuSound} from "./menuSounds";

describe("choiceSoundOf", () => {
    test("the buttons that change a value in place tick", () => {
        expect([TanksMenuAction.Mode, TanksMenuAction.Difficulty, TanksMenuAction.Stage, TanksMenuAction.RecordsTable].map(choiceSoundOf)).toEqual([MenuSound.Move, MenuSound.Move, MenuSound.Move, MenuSound.Move]);
    });

    test("the buttons that leave a menu go back and the others confirm", () => {
        expect([TanksMenuAction.CloseRecords, TanksMenuAction.CloseStats, TanksMenuAction.CancelReset, TanksMenuAction.CloseControls, TanksMenuAction.CloseSettings].map(choiceSoundOf)).toEqual([MenuSound.Back, MenuSound.Back, MenuSound.Back, MenuSound.Back, MenuSound.Back]);
        expect([TanksMenuAction.Play, TanksMenuAction.Resume, TanksMenuAction.ConfirmReset].map(choiceSoundOf)).toEqual([MenuSound.Confirm, MenuSound.Confirm, MenuSound.Confirm]);
    });

    test("a setting or fullscreen row leaves its sound to the value change", () => {
        expect([TanksMenuAction.Setting, TanksMenuAction.Fullscreen].map(choiceSoundOf)).toEqual([undefined, undefined]);
    });
});
