import {MAX_LOSS_FRACTION, MAX_SIMULATED_DELAY_MS} from "../../engine/network/networkConditions";
import {MAX_PLAY_CLIENTS, NO_PLAY_CLIENTS} from "../project/editorSettings";
import type {NetworkPlaySettings} from "../project/editorSettings";

export type NetworkPlayField = keyof NetworkPlaySettings;

export type NetworkPlayDraft = Readonly<Record<NetworkPlayField, string>>;

export interface NetworkPlayDraftCheck {
    readonly settings: NetworkPlaySettings | undefined;
    readonly problems: ReadonlyMap<NetworkPlayField, string>;
}

interface FieldRule {
    readonly min: number;
    readonly max: number;
    readonly whole: boolean;
    readonly problem: string;
}

export const NETWORK_PLAY_FIELDS: readonly NetworkPlayField[] = ["clientCount", "oneWayLatencyMs", "jitterMs", "lossFraction", "retransmitDelayMs"];

const MIN_DELAY_MS = 0;
const MIN_LOSS_FRACTION = 0;
const WHOLE_NUMBER = true;
const ANY_NUMBER = false;

function delayRule(name: string): FieldRule {
    return {min: MIN_DELAY_MS, max: MAX_SIMULATED_DELAY_MS, whole: ANY_NUMBER, problem: `${name} is a number of milliseconds from ${MIN_DELAY_MS} to ${MAX_SIMULATED_DELAY_MS}`};
}

const FIELD_RULES: Readonly<Record<NetworkPlayField, FieldRule>> = {
    clientCount: {min: NO_PLAY_CLIENTS, max: MAX_PLAY_CLIENTS, whole: WHOLE_NUMBER, problem: `Clients is a whole number from ${NO_PLAY_CLIENTS} to ${MAX_PLAY_CLIENTS}`},
    oneWayLatencyMs: delayRule("One-way latency"),
    jitterMs: delayRule("Jitter"),
    lossFraction: {min: MIN_LOSS_FRACTION, max: MAX_LOSS_FRACTION, whole: ANY_NUMBER, problem: `Loss is a fraction from ${MIN_LOSS_FRACTION} to ${MAX_LOSS_FRACTION}`},
    retransmitDelayMs: delayRule("Retransmit delay"),
};

export function networkPlayDraftOf(settings: NetworkPlaySettings): NetworkPlayDraft {
    return {
        clientCount: String(settings.clientCount),
        oneWayLatencyMs: String(settings.oneWayLatencyMs),
        jitterMs: String(settings.jitterMs),
        lossFraction: String(settings.lossFraction),
        retransmitDelayMs: String(settings.retransmitDelayMs),
    };
}

export function withNetworkPlayField(draft: NetworkPlayDraft, field: NetworkPlayField, text: string): NetworkPlayDraft {
    return {...draft, [field]: text};
}

export function isNetworkPlayDraftDirty(saved: NetworkPlaySettings, draft: NetworkPlayDraft): boolean {
    const savedDraft = networkPlayDraftOf(saved);
    return NETWORK_PLAY_FIELDS.some(field => savedDraft[field] !== draft[field]);
}

function fieldValue(text: string, rule: FieldRule): number | undefined {
    const trimmed = text.trim();
    if (trimmed.length === 0) return undefined;
    const value = Number(trimmed);
    if (!Number.isFinite(value) || value < rule.min || value > rule.max) return undefined;
    if (rule.whole && !Number.isInteger(value)) return undefined;
    return value;
}

export function checkNetworkPlayDraft(draft: NetworkPlayDraft): NetworkPlayDraftCheck {
    const problems = new Map<NetworkPlayField, string>();
    const values: Partial<Record<NetworkPlayField, number>> = {};
    for (const field of NETWORK_PLAY_FIELDS) {
        const rule = FIELD_RULES[field];
        const value = fieldValue(draft[field], rule);
        if (value === undefined) problems.set(field, rule.problem);
        else values[field] = value;
    }
    if (problems.size > 0) return {settings: undefined, problems};
    return {
        settings: {
            clientCount: values.clientCount!,
            oneWayLatencyMs: values.oneWayLatencyMs!,
            jitterMs: values.jitterMs!,
            lossFraction: values.lossFraction!,
            retransmitDelayMs: values.retransmitDelayMs!,
        },
        problems,
    };
}
