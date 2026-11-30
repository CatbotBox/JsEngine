import type {RandomSource} from "../math/randomSource";

export interface NetworkConditions {
    readonly oneWayLatencyMs: number;
    readonly jitterMs: number;
    readonly lossFraction: number;
    readonly retransmitDelayMs: number;
}

export const PERFECT_NETWORK_CONDITIONS: NetworkConditions = {
    oneWayLatencyMs: 0,
    jitterMs: 0,
    lossFraction: 0,
    retransmitDelayMs: 0,
};

export const MAX_SIMULATED_DELAY_MS = 10_000;
export const MAX_LOSS_FRACTION = 1;

export const NETWORK_CONDITION_KEYS: readonly (keyof NetworkConditions)[] = ["oneWayLatencyMs", "jitterMs", "lossFraction", "retransmitDelayMs"];

const MIN_CONDITION_VALUE = 0;
const DELIVERED_FIRST_TIME_DELAY_MS = 0;

export function networkConditionLimit(key: keyof NetworkConditions): number {
    return key === "lossFraction" ? MAX_LOSS_FRACTION : MAX_SIMULATED_DELAY_MS;
}

export function isNetworkConditionValue(key: keyof NetworkConditions, value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value >= MIN_CONDITION_VALUE && value <= networkConditionLimit(key);
}

export function isNetworkConditions(value: unknown): value is NetworkConditions {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
    const fields = value as {readonly [key: string]: unknown};
    return NETWORK_CONDITION_KEYS.every(key => isNetworkConditionValue(key, fields[key]));
}

export function networkConditionsOf(conditions: NetworkConditions): NetworkConditions {
    return {
        oneWayLatencyMs: conditions.oneWayLatencyMs,
        jitterMs: conditions.jitterMs,
        lossFraction: conditions.lossFraction,
        retransmitDelayMs: conditions.retransmitDelayMs,
    };
}

export function simulatedDeliveryMs(conditions: NetworkConditions, random: RandomSource, sentAtMs: number, previousDeliveryMs: number): number {
    const jitterMs = random.next() * conditions.jitterMs;
    const retransmitted = random.next() < conditions.lossFraction;
    const arrivalMs = sentAtMs + conditions.oneWayLatencyMs + jitterMs + (retransmitted ? conditions.retransmitDelayMs : DELIVERED_FIRST_TIME_DELAY_MS);
    return Math.max(arrivalMs, previousDeliveryMs);
}
