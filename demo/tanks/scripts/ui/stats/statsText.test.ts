import {describe, expect, test} from "@jsengine/engine/testing";
import {playedTextOf} from "./statsText";

const FORMATS = {minutesFormat: "{minutes} min", hoursFormat: "{hours} h {minutes} min"};
const MS_PER_MINUTE = 60_000;

describe("stats text", () => {
    test("shows the time played in whole minutes, with hours from the first one on", () => {
        expect([0, 0.9, 1, 59.9, 60, 125].map(minutes => playedTextOf(FORMATS, minutes * MS_PER_MINUTE))).toEqual(["0 min", "0 min", "1 min", "59 min", "1 h 0 min", "2 h 5 min"]);
    });
});
