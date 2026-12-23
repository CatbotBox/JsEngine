import {describe, expect, test} from "@jsengine/engine/testing";
import {Customer, CustomerMood} from "../components";
import {StormOutConfig} from "../../generated/config";
import {CustomerClip, customerClipOf} from "./customerClips";

const STORM_OUT = Object.assign(new StormOutConfig(), {shakeMs: 300});
const AT_COUNTER = true;
const ON_THE_WAY = false;
const LAST_TRY = 1;
const TRIES = 3;

function customer(fields: Partial<Customer>): Customer {
    return Object.assign(new Customer(), {patience: TRIES}, fields);
}

describe("customer clips", () => {
    test("a customer walks in, then stands at the counter", () => {
        expect(customerClipOf(customer({}), ON_THE_WAY, STORM_OUT)).toBe(CustomerClip.Walk);
        expect(customerClipOf(customer({}), AT_COUNTER, STORM_OUT)).toBe(CustomerClip.Idle);
    });

    test("a steep price or the last try makes them impatient", () => {
        expect(customerClipOf(customer({reply: "Close!", mood: CustomerMood.Close}), AT_COUNTER, STORM_OUT)).toBe(CustomerClip.Idle);
        expect(customerClipOf(customer({reply: "Too steep!", mood: CustomerMood.Steep}), AT_COUNTER, STORM_OUT)).toBe(CustomerClip.Impatient);
        expect(customerClipOf(customer({reply: "Close!", mood: CustomerMood.Close, patience: LAST_TRY}), AT_COUNTER, STORM_OUT)).toBe(CustomerClip.Impatient);
    });

    test("they leave as they feel, and shake with anger before storming out", () => {
        expect(customerClipOf(customer({leaving: true, mood: CustomerMood.Happy}), ON_THE_WAY, STORM_OUT)).toBe(CustomerClip.LeaveHappy);
        expect(customerClipOf(customer({leaving: true, mood: CustomerMood.Sad}), ON_THE_WAY, STORM_OUT)).toBe(CustomerClip.LeaveSad);
        expect(customerClipOf(customer({leaving: true, mood: CustomerMood.Stormed, moodMs: 0}), AT_COUNTER, STORM_OUT)).toBe(CustomerClip.Angry);
        expect(customerClipOf(customer({leaving: true, mood: CustomerMood.Stormed, moodMs: STORM_OUT.shakeMs}), AT_COUNTER, STORM_OUT)).toBe(CustomerClip.LeaveAngry);
    });
});
