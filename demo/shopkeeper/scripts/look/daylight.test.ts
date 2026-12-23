import {describe, expect, test} from "@jsengine/engine/testing";
import {DaylightSurface} from "../components";
import {DaylightHour} from "../../generated/config";
import {lightOn} from "./daylight";

const MORNING = Object.assign(new DaylightHour(), {dayShare: 0, roomTint: 0x000000, skyTint: 0x102030, lightTint: 0xffffff, lightOpacity: 1, lampOpacity: 0});
const NOON = Object.assign(new DaylightHour(), {dayShare: 0.5, roomTint: 0x646464, skyTint: 0x102030, lightTint: 0xffffff, lightOpacity: 0.5, lampOpacity: 0});
const EVENING = Object.assign(new DaylightHour(), {dayShare: 1, roomTint: 0x000000, skyTint: 0x405060, lightTint: 0xffffff, lightOpacity: 0, lampOpacity: 1});
const HOURS = [MORNING, NOON, EVENING];
const MID_MORNING = 0.25;
const AFTERNOON = 0.75;

describe("daylight", () => {
    test("matches the first and last hour at the ends of the day", () => {
        expect(lightOn(DaylightSurface.Sky, HOURS, MORNING.dayShare)).toEqual({tint: MORNING.skyTint, opacity: 1});
        expect(lightOn(DaylightSurface.Sky, HOURS, EVENING.dayShare)).toEqual({tint: EVENING.skyTint, opacity: 1});
    });

    test("fades between two hours", () => {
        expect(lightOn(DaylightSurface.Room, HOURS, MID_MORNING).tint).toBe(0x323232);
        expect(lightOn(DaylightSurface.Light, HOURS, MID_MORNING).opacity).toBe(0.75);
    });

    test("the lamp comes up as the light from the door goes", () => {
        expect(lightOn(DaylightSurface.Lamp, HOURS, NOON.dayShare).opacity).toBe(0);
        expect(lightOn(DaylightSurface.Lamp, HOURS, AFTERNOON).opacity).toBe(0.5);
        expect(lightOn(DaylightSurface.Light, HOURS, AFTERNOON).opacity).toBe(0.25);
    });
});
