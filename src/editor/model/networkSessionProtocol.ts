import {isNetworkConditions, networkConditionsOf} from "../../engine/network/networkConditions";
import type {NetworkConditions} from "../../engine/network/networkConditions";

export const NETWORK_SESSION_MESSAGE_TYPE = "jsengine-network-session";

export interface NetworkSessionPort {
    postMessage(message: unknown, transfer: ArrayBuffer[]): void;
    addEventListener(type: "message", listener: (event: {readonly data: unknown}) => void): void;
    start(): void;
    close(): void;
}

export interface JoinNetworkSessionMessage {
    readonly type: typeof NETWORK_SESSION_MESSAGE_TYPE;
    readonly kind: "join";
    readonly port: NetworkSessionPort;
    readonly conditions: NetworkConditions;
}

export interface AcceptNetworkPortMessage {
    readonly type: typeof NETWORK_SESSION_MESSAGE_TYPE;
    readonly kind: "accept";
    readonly port: NetworkSessionPort;
}

export interface NetworkConditionsMessage {
    readonly type: typeof NETWORK_SESSION_MESSAGE_TYPE;
    readonly kind: "conditions";
    readonly conditions: NetworkConditions;
}

export type NetworkSessionMessage = JoinNetworkSessionMessage | AcceptNetworkPortMessage | NetworkConditionsMessage;

type MessageFields = {readonly [key: string]: unknown};

const MESSAGE_PORT_METHODS: readonly string[] = ["postMessage", "addEventListener", "start", "close"];

function isRecord(value: unknown): value is MessageFields {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isMessagePort(value: unknown): value is NetworkSessionPort {
    if (!isRecord(value)) return false;
    return MESSAGE_PORT_METHODS.every(method => typeof value[method] === "function");
}

export function isNetworkSessionMessage(value: unknown): value is NetworkSessionMessage {
    if (!isRecord(value) || value.type !== NETWORK_SESSION_MESSAGE_TYPE) return false;
    switch (value.kind) {
        case "join":
            return isMessagePort(value.port) && isNetworkConditions(value.conditions);
        case "accept":
            return isMessagePort(value.port);
        case "conditions":
            return isNetworkConditions(value.conditions);
        default:
            return false;
    }
}

export function joinNetworkSessionMessage(port: NetworkSessionPort, conditions: NetworkConditions): JoinNetworkSessionMessage {
    return {type: NETWORK_SESSION_MESSAGE_TYPE, kind: "join", port, conditions: networkConditionsOf(conditions)};
}

export function acceptNetworkPortMessage(port: NetworkSessionPort): AcceptNetworkPortMessage {
    return {type: NETWORK_SESSION_MESSAGE_TYPE, kind: "accept", port};
}

export function networkConditionsMessage(conditions: NetworkConditions): NetworkConditionsMessage {
    return {type: NETWORK_SESSION_MESSAGE_TYPE, kind: "conditions", conditions: networkConditionsOf(conditions)};
}
