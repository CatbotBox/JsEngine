import {CustomerMood} from "../components";
import type {Customer} from "../components";
import {ShopStance} from "../../generated/resources";
import type {StormOutConfig} from "../../generated/resources";

export const CustomerClip = {
    Walk: "walk",
    Idle: "idle",
    Impatient: "impatient",
    Restless: "restless",
    Humble: "humble",
    Knowing: "knowing",
    Proud: "proud",
    Shifty: "shifty",
    Browsing: "browsing",
    Angry: "angry",
    LeaveHappy: "leaveHappy",
    LeaveSad: "leaveSad",
    LeaveAngry: "leaveAngry",
} as const;

export type CustomerClip = typeof CustomerClip[keyof typeof CustomerClip];

export function isShaking(customer: Readonly<Customer>, stormOut: StormOutConfig): boolean {
    return customer.leaving && customer.mood === CustomerMood.Stormed && customer.moodMs < stormOut.shakeMs;
}

const STANCE_CLIPS: Readonly<Record<ShopStance, CustomerClip>> = {
    [ShopStance.Rest]: CustomerClip.Idle,
    [ShopStance.Restless]: CustomerClip.Restless,
    [ShopStance.Humble]: CustomerClip.Humble,
    [ShopStance.Knowing]: CustomerClip.Knowing,
    [ShopStance.Proud]: CustomerClip.Proud,
    [ShopStance.Shifty]: CustomerClip.Shifty,
    [ShopStance.Browsing]: CustomerClip.Browsing,
};

export interface WaitingLook {
    readonly atCounter: boolean;
    readonly lastChance: boolean;
    readonly stance: ShopStance;
}

export function customerClipOf(customer: Readonly<Customer>, {atCounter, lastChance, stance}: WaitingLook, stormOut: StormOutConfig): CustomerClip {
    if (isShaking(customer, stormOut)) return CustomerClip.Angry;
    if (!customer.leaving) return !atCounter ? CustomerClip.Walk : lastChance || customer.mood === CustomerMood.Steep ? CustomerClip.Impatient : STANCE_CLIPS[stance];
    if (customer.mood === CustomerMood.Stormed) return CustomerClip.LeaveAngry;
    return customer.mood === CustomerMood.Happy ? CustomerClip.LeaveHappy : CustomerClip.LeaveSad;
}
