import {describe, expect, test} from "@jsengine/engine/testing";
import {DaylightSurface} from "../components";
import {Color} from "@jsengine/engine/rendering";
import {DaylightHour} from "../../generated/resources";
import {lightOn} from "./daylight";

const MORNING = Object.assign(new DaylightHour(), {dayShare: 0, roomTint: Color.hex("#000000"), skyTint: Color.hex("#102030"), lightTint: Color.hex("#ffffff"), lightOpacity: 1, lampOpacity: 0});
const NOON = Object.assign(new DaylightHour(), {dayShare: 0.5, roomTint: Color.hex("#646464"), skyTint: Color.hex("#102030"), lightTint: Color.hex("#ffffff"), lightOpacity: 0.5, lampOpacity: 0});
const EVENING = Object.assign(new DaylightHour(), {dayShare: 1, roomTint: Color.hex("#000000"), skyTint: Color.hex("#405060"), lightTint: Color.hex("#ffffff"), lightOpacity: 0, lampOpacity: 1});
const HOURS = [MORNING, NOON, EVENING];
const MID_MORNING = 0.25;
const AFTERNOON = 0.75;

describe("daylight", () => {
    test("matches the first and last hour at the ends of the day", () => {
        expect(lightOn(DaylightSurface.Sky, HOURS, MORNING.dayShare)).toEqual({tint: MORNING.skyTint, opacity: 1});
        expect(lightOn(DaylightSurface.Sky, HOURS, EVENING.dayShare)).toEqual({tint: EVENING.skyTint, opacity: 1});
    });

    test("fades between two hours", () => {
        expect(lightOn(DaylightSurface.Room, HOURS, MID_MORNING).tint).toBe(Color.hex("#323232"));
        expect(lightOn(DaylightSurface.Light, HOURS, MID_MORNING).opacity).toBe(0.75);
    });

    test("the lamp comes up as the light from the door goes", () => {
        expect(lightOn(DaylightSurface.Lamp, HOURS, NOON.dayShare).opacity).toBe(0);
        expect(lightOn(DaylightSurface.Lamp, HOURS, AFTERNOON).opacity).toBe(0.5);
        expect(lightOn(DaylightSurface.Light, HOURS, AFTERNOON).opacity).toBe(0.25);
    });
});
