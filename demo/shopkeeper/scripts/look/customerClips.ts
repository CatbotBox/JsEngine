import {CustomerMood} from "../components";
import type {Customer} from "../components";
import type {StormOutConfig} from "../../generated/config";

const LAST_TRY = 1;

export const CustomerClip = {
    Walk: "walk",
    Idle: "idle",
    Impatient: "impatient",
    Angry: "angry",
    LeaveHappy: "leaveHappy",
    LeaveSad: "leaveSad",
    LeaveAngry: "leaveAngry",
} as const;

export type CustomerClip = typeof CustomerClip[keyof typeof CustomerClip];

export function isShaking(customer: Readonly<Customer>, stormOut: StormOutConfig): boolean {
    return customer.leaving && customer.mood === CustomerMood.Stormed && customer.moodMs < stormOut.shakeMs;
}

function waitsImpatiently(customer: Readonly<Customer>): boolean {
    return customer.reply !== "" && (customer.patience === LAST_TRY || customer.mood === CustomerMood.Steep);
}

export function customerClipOf(customer: Readonly<Customer>, atCounter: boolean, stormOut: StormOutConfig): CustomerClip {
    if (isShaking(customer, stormOut)) return CustomerClip.Angry;
    if (!customer.leaving) return !atCounter ? CustomerClip.Walk : waitsImpatiently(customer) ? CustomerClip.Impatient : CustomerClip.Idle;
    if (customer.mood === CustomerMood.Stormed) return CustomerClip.LeaveAngry;
    return customer.mood === CustomerMood.Happy ? CustomerClip.LeaveHappy : CustomerClip.LeaveSad;
}
