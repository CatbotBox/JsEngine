import {PIXEL_SCALE_LIMITS} from "../rendering/pixelScale";
import {RENDER_BACKEND_KINDS} from "../rendering/renderBackend";
import type {RenderBackendKind} from "../rendering/renderBackend";

export type ProjectTarget = "web" | "window" | "terminal";

export interface ProjectTargetSettings {
    readonly backend?: RenderBackendKind;
    readonly pixelScale?: number;
}

export interface WebTargetSettings extends ProjectTargetSettings {
    readonly installable?: boolean;
}

export type ServerTarget = "server";

export interface LastingWorldSettings {
    readonly maxPlayers: number;
}

export interface ServerTargetSettings {
    readonly port?: number;
    readonly lastingWorld?: LastingWorldSettings;
}

export type ProjectTargets = Readonly<Partial<Record<ProjectTarget, ProjectTargetSettings>>> & {
    readonly web?: WebTargetSettings;
    readonly server?: ServerTargetSettings;
};

export interface TargetRenderDefaults {
    readonly backend: RenderBackendKind;
    readonly pixelScale?: number;
}

export const TARGETS_MANIFEST_KEY = "targets";
export const TARGET_BACKEND_KEY = "backend";
export const TARGET_PIXEL_SCALE_KEY = "pixelScale";
export const TARGET_INSTALLABLE_KEY = "installable";
export const INSTALLABLE_TARGET: ProjectTarget = "web";
export const DEFAULT_WEB_INSTALLABLE = true;
export const PROJECT_TARGETS: readonly ProjectTarget[] = ["web", "window", "terminal"];
export const SERVER_TARGET: ServerTarget = "server";
export const SERVER_PORT_KEY = "port";
export const SERVER_LASTING_WORLD_KEY = "lastingWorld";
export const LASTING_WORLD_MAX_PLAYERS_KEY = "maxPlayers";
export const LASTING_WORLD_PLAYER_LIMITS = {min: 1, max: 2000} as const;
export const DEFAULT_GAME_SERVER_PORT = 7777;
export const ANY_FREE_PORT = 0;
export const MAX_PORT = 65535;
export {PIXEL_SCALE_LIMITS};

export const TARGET_RENDER_BACKENDS: Readonly<Record<ProjectTarget, readonly RenderBackendKind[]>> = {
    web: RENDER_BACKEND_KINDS,
    window: RENDER_BACKEND_KINDS,
    terminal: ["cells"],
};

export const TARGET_DEFAULT_BACKENDS: Readonly<Record<ProjectTarget, RenderBackendKind>> = {
    web: "pixels",
    window: "pixels",
    terminal: "cells",
};

const CELLS_BACKEND: RenderBackendKind = "cells";
const NO_SETTINGS: ProjectTargetSettings = {};

export function isProjectTarget(value: unknown): value is ProjectTarget {
    return PROJECT_TARGETS.some(target => target === value);
}

export function isPort(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= ANY_FREE_PORT && value <= MAX_PORT;
}

export function serverTargetOf(targets: ProjectTargets | undefined): ServerTargetSettings | undefined {
    return targets?.server;
}

export function lastingWorldOf(targets: ProjectTargets | undefined): LastingWorldSettings | undefined {
    return targets?.server?.lastingWorld;
}

export function serverPortOf(settings: ServerTargetSettings): number {
    return settings.port ?? DEFAULT_GAME_SERVER_PORT;
}

export function targetDrawsPixels(target: ProjectTarget): boolean {
    return TARGET_RENDER_BACKENDS[target].some(backend => backend !== CELLS_BACKEND);
}

export function isPixelScale(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= PIXEL_SCALE_LIMITS.min && value <= PIXEL_SCALE_LIMITS.max;
}

export function declaredTargets(targets: ProjectTargets | undefined): ProjectTarget[] {
    const namesRenderTargets = targets !== undefined && PROJECT_TARGETS.some(target => targets[target] !== undefined);
    return PROJECT_TARGETS.filter(target => !namesRenderTargets || targets[target] !== undefined);
}

export function targetSettingsOf(targets: ProjectTargets | undefined, target: ProjectTarget): ProjectTargetSettings {
    return targets?.[target] ?? NO_SETTINGS;
}

export function isWebInstallable(targets: ProjectTargets | undefined): boolean {
    return targets?.web?.installable ?? DEFAULT_WEB_INSTALLABLE;
}

export function targetRenderDefaults(targets: ProjectTargets | undefined, target: ProjectTarget): TargetRenderDefaults {
    const settings = targetSettingsOf(targets, target);
    const backend = settings.backend ?? TARGET_DEFAULT_BACKENDS[target];
    return settings.pixelScale === undefined ? {backend} : {backend, pixelScale: settings.pixelScale};
}
