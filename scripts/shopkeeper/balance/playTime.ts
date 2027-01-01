import {SECONDS_PER_MINUTE} from "../../../src/engine/math/units";
import type {ShopConfig} from "../../../demo/shopkeeper/generated/resources";
import type {VisitCounts} from "./runTypes";

const WALKS_PER_CUSTOMER = 2;

export const THINKING_SECONDS = {
    customer: 3,
    ask: 2.5,
    restock: 1,
    evening: 12,
    morning: 8,
    upgrade: 4,
} as const;

function walkSecondsPerCustomer(config: ShopConfig): number {
    return WALKS_PER_CUSTOMER * Math.abs(config.counterXUnits - config.doorXUnits) / config.walkUnitsPerSecond;
}

export function minutesPlayed(config: ShopConfig, counts: VisitCounts, evenings: number, upgrades: number): number {
    const seconds = counts.customers * (walkSecondsPerCustomer(config) + THINKING_SECONDS.customer) + counts.asks * THINKING_SECONDS.ask
        + counts.restocks * THINKING_SECONDS.restock + evenings * (THINKING_SECONDS.evening + THINKING_SECONDS.morning) + upgrades * THINKING_SECONDS.upgrade;
    return seconds / SECONDS_PER_MINUTE;
}
