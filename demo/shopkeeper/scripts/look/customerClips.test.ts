import {describe, expect, test} from "@jsengine/engine/testing";
import {Customer, CustomerMood} from "../components";
import {ShopStance, StormOutConfig} from "../../generated/resources";
import {CustomerClip, customerClipOf} from "./customerClips";
import type {WaitingLook} from "./customerClips";

const STORM_OUT = Object.assign(new StormOutConfig(), {shakeMs: 300});
const AT_COUNTER: WaitingLook = {atCounter: true, lastChance: false, stance: ShopStance.Humble};
const ON_LAST_TRY: WaitingLook = {...AT_COUNTER, lastChance: true};
const ON_THE_WAY: WaitingLook = {...AT_COUNTER, atCounter: false};

function customer(fields: Partial<Customer>): Customer {
    return Object.assign(new Customer(), fields);
}

describe("customer clips", () => {
    test("a customer walks in, then waits in the stance of their manner", () => {
        expect(customerClipOf(customer({}), ON_THE_WAY, STORM_OUT)).toBe(CustomerClip.Walk);
        expect(customerClipOf(customer({}), AT_COUNTER, STORM_OUT)).toBe(CustomerClip.Humble);
    });

    test("a steep price or the last try makes them impatient", () => {
        expect(customerClipOf(customer({mood: CustomerMood.Close}), AT_COUNTER, STORM_OUT)).toBe(CustomerClip.Humble);
        expect(customerClipOf(customer({mood: CustomerMood.Steep}), AT_COUNTER, STORM_OUT)).toBe(CustomerClip.Impatient);
        expect(customerClipOf(customer({mood: CustomerMood.Close}), ON_LAST_TRY, STORM_OUT)).toBe(CustomerClip.Impatient);
    });

    test("they leave as they feel, and shake with anger before storming out", () => {
        expect(customerClipOf(customer({leaving: true, mood: CustomerMood.Happy}), ON_THE_WAY, STORM_OUT)).toBe(CustomerClip.LeaveHappy);
        expect(customerClipOf(customer({leaving: true, mood: CustomerMood.Sad}), ON_THE_WAY, STORM_OUT)).toBe(CustomerClip.LeaveSad);
        expect(customerClipOf(customer({leaving: true, mood: CustomerMood.Stormed, moodMs: 0}), AT_COUNTER, STORM_OUT)).toBe(CustomerClip.Angry);
        expect(customerClipOf(customer({leaving: true, mood: CustomerMood.Stormed, moodMs: STORM_OUT.shakeMs}), AT_COUNTER, STORM_OUT)).toBe(CustomerClip.LeaveAngry);
    });
});
