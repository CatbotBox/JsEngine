import {PIXEL_SCALE_LIMITS} from "../rendering/pixelScale";
import {isRenderBackendKind} from "../rendering/renderBackend";
import type {RenderBackendKind} from "../rendering/renderBackend";
import {ANY_FREE_PORT, INSTALLABLE_TARGET, isPixelScale, isPort, LASTING_WORLD_MAX_PLAYERS_KEY, LASTING_WORLD_PLAYER_LIMITS, MAX_PORT, PROJECT_TARGETS, SERVER_LASTING_WORLD_KEY, SERVER_PORT_KEY, SERVER_TARGET, TARGET_BACKEND_KEY, TARGET_INSTALLABLE_KEY, TARGET_PIXEL_SCALE_KEY, TARGET_RENDER_BACKENDS, targetDrawsPixels, TARGETS_MANIFEST_KEY} from "./projectTargets";
import type {LastingWorldSettings, ProjectTarget, ProjectTargets, ProjectTargetSettings, ServerTargetSettings, WebTargetSettings} from "./projectTargets";

const TARGET_SETTING_KEYS: readonly string[] = [TARGET_BACKEND_KEY, TARGET_PIXEL_SCALE_KEY];
const INSTALLABLE_TARGET_SETTING_KEYS: readonly string[] = [TARGET_BACKEND_KEY, TARGET_PIXEL_SCALE_KEY, TARGET_INSTALLABLE_KEY];
const SERVER_SETTING_KEYS: readonly string[] = [SERVER_PORT_KEY, SERVER_LASTING_WORLD_KEY];

type JsonFields = {readonly [key: string]: unknown};

function isJsonObject(value: unknown): value is JsonFields {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function listed(names: readonly string[]): string {
    return names.join(", ");
}

function manifestTargetNames(): string[] {
    return [...PROJECT_TARGETS, SERVER_TARGET];
}

function settingKeysOf(target: ProjectTarget): readonly string[] {
    return target === INSTALLABLE_TARGET ? INSTALLABLE_TARGET_SETTING_KEYS : TARGET_SETTING_KEYS;
}

function backendProblem(target: ProjectTarget, value: unknown): string | undefined {
    const allowed = TARGET_RENDER_BACKENDS[target];
    if (typeof value === "string" && isRenderBackendKind(value) && allowed.includes(value)) return undefined;
    return `"${TARGETS_MANIFEST_KEY}.${target}.${TARGET_BACKEND_KEY}" must be one of ${listed(allowed)} (the backends the ${target} target renders with), got ${JSON.stringify(value)}`;
}

function pixelScaleProblem(target: ProjectTarget, value: unknown): string | undefined {
    const label = `"${TARGETS_MANIFEST_KEY}.${target}.${TARGET_PIXEL_SCALE_KEY}"`;
    if (!targetDrawsPixels(target)) return `${label}: the ${target} target draws cells, so it has no pixel scale; remove it`;
    if (isPixelScale(value)) return undefined;
    return `${label} must be a whole number of device pixels per framebuffer pixel from ${PIXEL_SCALE_LIMITS.min} to ${PIXEL_SCALE_LIMITS.max}, got ${JSON.stringify(value)}`;
}

function installableProblem(target: ProjectTarget, value: unknown): string | undefined {
    const label = `"${TARGETS_MANIFEST_KEY}.${target}.${TARGET_INSTALLABLE_KEY}"`;
    if (target !== INSTALLABLE_TARGET) return `${label}: only the ${INSTALLABLE_TARGET} target is installed from a page, so the ${target} target has no such setting; remove it`;
    return typeof value === "boolean" ? undefined : `${label} must be true or false, got ${JSON.stringify(value)}`;
}

function targetSettingsProblems(target: ProjectTarget, value: unknown): {readonly settings?: WebTargetSettings, readonly problems: string[]} {
    const label = `"${TARGETS_MANIFEST_KEY}.${target}"`;
    if (!isJsonObject(value)) return {problems: [`${label} must be an object {${settingKeysOf(target).map(key => `"${key}"?`).join(", ")}} ({} keeps the defaults), got ${JSON.stringify(value)}`]};
    const problems = Object.keys(value)
        .filter(key => !INSTALLABLE_TARGET_SETTING_KEYS.includes(key))
        .map(key => `"${TARGETS_MANIFEST_KEY}.${target}.${key}" is not a target setting; the settings are ${listed(settingKeysOf(target))}`);
    const backend = value[TARGET_BACKEND_KEY];
    const pixelScale = value[TARGET_PIXEL_SCALE_KEY];
    const installable = value[TARGET_INSTALLABLE_KEY];
    const backendIssue = backend === undefined ? undefined : backendProblem(target, backend);
    const pixelScaleIssue = pixelScale === undefined ? undefined : pixelScaleProblem(target, pixelScale);
    const installableIssue = installable === undefined ? undefined : installableProblem(target, installable);
    if (backendIssue !== undefined) problems.push(backendIssue);
    if (pixelScaleIssue !== undefined) problems.push(pixelScaleIssue);
    if (installableIssue !== undefined) problems.push(installableIssue);
    if (problems.length > 0) return {problems};
    return {
        settings: {
            ...(backend === undefined ? {} : {backend: backend as RenderBackendKind}),
            ...(pixelScale === undefined ? {} : {pixelScale: pixelScale as number}),
            ...(installable === undefined ? {} : {installable: installable as boolean}),
        },
        problems,
    };
}

function lastingWorldProblem(value: unknown): string | undefined {
    const {min, max} = LASTING_WORLD_PLAYER_LIMITS, players = isJsonObject(value) ? value[LASTING_WORLD_MAX_PLAYERS_KEY] : undefined;
    if (isJsonObject(value) && Object.keys(value).length === 1 && typeof players === "number" && Number.isSafeInteger(players) && players >= min && players <= max) return undefined;
    return `"${TARGETS_MANIFEST_KEY}.${SERVER_TARGET}.${SERVER_LASTING_WORLD_KEY}" must be {"${LASTING_WORLD_MAX_PLAYERS_KEY}": <a whole number from ${min} to ${max}>}, got ${JSON.stringify(value)}`;
}

function serverSettingsProblems(value: unknown): {readonly settings?: ServerTargetSettings, readonly problems: string[]} {
    const label = `"${TARGETS_MANIFEST_KEY}.${SERVER_TARGET}"`;
    if (!isJsonObject(value)) return {problems: [`${label} must be an object {"${SERVER_PORT_KEY}"?, "${SERVER_LASTING_WORLD_KEY}"?} ({} keeps the defaults), got ${JSON.stringify(value)}`]};
    const problems = Object.keys(value)
        .filter(key => !SERVER_SETTING_KEYS.includes(key))
        .map(key => `"${TARGETS_MANIFEST_KEY}.${SERVER_TARGET}.${key}" is not a server setting; the settings are ${listed(SERVER_SETTING_KEYS)}`);
    const port = value[SERVER_PORT_KEY];
    if (port !== undefined && !isPort(port)) {
        problems.push(`"${TARGETS_MANIFEST_KEY}.${SERVER_TARGET}.${SERVER_PORT_KEY}" must be a whole number from ${ANY_FREE_PORT} (any free port) to ${MAX_PORT}, got ${JSON.stringify(port)}`);
    }
    const lastingWorld = value[SERVER_LASTING_WORLD_KEY], lastingWorldIssue = lastingWorld === undefined ? undefined : lastingWorldProblem(lastingWorld);
    if (lastingWorldIssue !== undefined) problems.push(lastingWorldIssue);
    if (problems.length > 0) return {problems};
    return {settings: {...(port === undefined ? {} : {port: port as number}), ...(lastingWorld === undefined ? {} : {lastingWorld: lastingWorld as LastingWorldSettings})}, problems};
}

export function targetsProblems(value: unknown): {readonly targets?: ProjectTargets, readonly problems: string[]} {
    if (value === undefined) return {problems: []};
    const shape = `an object keyed by target (${listed(manifestTargetNames())}), each holding that target's settings`;
    if (!isJsonObject(value)) return {problems: [`"${TARGETS_MANIFEST_KEY}" must be ${shape} when present, got ${JSON.stringify(value)}`]};
    const keys = Object.keys(value);
    if (keys.length === 0) return {problems: [`"${TARGETS_MANIFEST_KEY}" lists no target; name at least one of ${listed(manifestTargetNames())}, or remove it to build for every render target`]};
    const problems = keys
        .filter(key => !manifestTargetNames().includes(key))
        .map(key => `"${TARGETS_MANIFEST_KEY}.${key}" is not a target; the targets are ${listed(manifestTargetNames())}`);
    const targets: Partial<Record<ProjectTarget, ProjectTargetSettings>> & {server?: ServerTargetSettings} = {};
    for (const target of PROJECT_TARGETS) {
        if (!(target in value)) continue;
        const checked = targetSettingsProblems(target, value[target]);
        problems.push(...checked.problems);
        if (checked.settings !== undefined) targets[target] = checked.settings;
    }
    if (SERVER_TARGET in value) {
        const checked = serverSettingsProblems(value[SERVER_TARGET]);
        problems.push(...checked.problems);
        if (checked.settings !== undefined) targets.server = checked.settings;
    }
    return problems.length > 0 ? {problems} : {targets, problems};
}
