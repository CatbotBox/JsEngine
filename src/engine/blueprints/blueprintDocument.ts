import {NetworkRoles} from "../core/networkRoles";
import type {SceneJsonObject} from "../scene/sceneDocument";
import type {BlueprintValue, BlueprintValueType} from "./blueprintValues";

export type BlueprintRoles = keyof typeof NetworkRoles;

export const DEFAULT_BLUEPRINT_ROLES: BlueprintRoles = "ClientAndServer";
export const BLUEPRINT_PIN_SEPARATOR = ".";

export interface BlueprintComponent {
    readonly name: string;
    readonly category: string;
    readonly requires: readonly string[];
    readonly includeDisabled: boolean;
}

export interface BlueprintVariable {
    readonly name: string;
    readonly type: BlueprintValueType;
    readonly default: BlueprintValue;
}

export interface BlueprintSettings {
    readonly after: readonly string[];
    readonly before: readonly string[];
    readonly roles: BlueprintRoles;
    readonly predicted: boolean;
}

export type BlueprintNodePosition = readonly [x: number, y: number];

export interface BlueprintNode {
    readonly id: string;
    readonly type: string;
    readonly at: BlueprintNodePosition;
    readonly values: SceneJsonObject;
}

export type BlueprintLink = readonly [from: string, to: string];

export interface BlueprintParameter {
    readonly name: string;
    readonly type: BlueprintValueType;
}

export interface BlueprintFunction {
    readonly name: string;
    readonly exported: boolean;
    readonly inputs: readonly BlueprintParameter[];
    readonly outputs: readonly BlueprintParameter[];
    readonly nodes: readonly BlueprintNode[];
    readonly links: readonly BlueprintLink[];
}

export interface BlueprintDocument {
    readonly component: BlueprintComponent;
    readonly variables: readonly BlueprintVariable[];
    readonly settings: BlueprintSettings;
    readonly nodes: readonly BlueprintNode[];
    readonly links: readonly BlueprintLink[];
    readonly functions: readonly BlueprintFunction[];
}

export function isBlueprintRoles(value: unknown): value is BlueprintRoles {
    return typeof value === "string" && Object.hasOwn(NetworkRoles, value);
}

export function blueprintRolesList(): string {
    return Object.keys(NetworkRoles).join(", ");
}
