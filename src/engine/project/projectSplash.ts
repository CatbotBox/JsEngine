import {SPRITE_IMAGE_ASSET_TYPE} from "../rendering/2d/spriteImageAssetType";
import {projectRelativePath} from "./projectPaths";

export const SPLASH_MANIFEST_KEY = "splash";
export const SPLASH_IMAGE_KEY = "image";
export const SPLASH_TEXT_KEY = "text";
export const SPLASH_DURATION_KEY = "durationMs";
export const SPLASH_SKIPPABLE_KEY = "skippable";
export const DEFAULT_SPLASH_DURATION_MS = 2000;
export const SPLASH_DURATION_LIMITS_MS = {min: 500, max: 10000} as const;
export const DEFAULT_SPLASH_SKIPPABLE = true;
export const NO_SPLASH = false;

export interface ProjectSplash {
    readonly image?: string;
    readonly text?: string;
    readonly durationMs: number;
    readonly skippable: boolean;
}

export type ProjectSplashSetting = ProjectSplash | typeof NO_SPLASH;

const SPLASH_SETTING_KEYS: readonly string[] = [SPLASH_IMAGE_KEY, SPLASH_TEXT_KEY, SPLASH_DURATION_KEY, SPLASH_SKIPPABLE_KEY];
const CREDIT_SPLASH: ProjectSplash = {durationMs: DEFAULT_SPLASH_DURATION_MS, skippable: DEFAULT_SPLASH_SKIPPABLE};

type SplashFields = {readonly [key: string]: unknown};

interface CheckedSplash {
    readonly splash?: ProjectSplash;
    readonly problems: string[];
}

function isSplashObject(value: unknown): value is SplashFields {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function settingLabel(key: string): string {
    return `"${SPLASH_MANIFEST_KEY}.${key}"`;
}

function imageProblem(value: unknown, fileExists: ((path: string) => boolean) | undefined): {readonly image?: string, readonly problem?: string} {
    const label = settingLabel(SPLASH_IMAGE_KEY);
    if (typeof value !== "string" || value.trim().length === 0) return {problem: `${label} must be a non-empty string path, got ${JSON.stringify(value)}`};
    const image = projectRelativePath(value.trim());
    if (image === undefined) return {problem: `${label} ${JSON.stringify(value)} must be a relative path that stays inside the project folder`};
    if (!SPRITE_IMAGE_ASSET_TYPE.fileSuffixes.some(suffix => image.toLowerCase().endsWith(suffix))) return {problem: `${label} ${JSON.stringify(value)} must name a ${SPRITE_IMAGE_ASSET_TYPE.fileSuffixes.join(", ")} image`};
    if (fileExists !== undefined && !fileExists(image)) return {problem: `${label} names ${image}, which does not exist in the project folder`};
    return {image};
}

function textProblem(value: unknown): {readonly text?: string, readonly problem?: string} {
    if (typeof value === "string" && value.trim().length > 0) return {text: value.trim()};
    return {problem: `${settingLabel(SPLASH_TEXT_KEY)} must be a non-empty string, got ${JSON.stringify(value)}`};
}

function isSplashDuration(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value >= SPLASH_DURATION_LIMITS_MS.min && value <= SPLASH_DURATION_LIMITS_MS.max;
}

function splashSettingsProblems(value: SplashFields, fileExists: ((path: string) => boolean) | undefined): CheckedSplash {
    const problems = Object.keys(value)
        .filter(key => !SPLASH_SETTING_KEYS.includes(key))
        .map(key => `${settingLabel(key)} is not a splash setting; the settings are ${SPLASH_SETTING_KEYS.join(", ")}`);
    const image = value[SPLASH_IMAGE_KEY] === undefined ? {} : imageProblem(value[SPLASH_IMAGE_KEY], fileExists);
    const text = value[SPLASH_TEXT_KEY] === undefined ? {} : textProblem(value[SPLASH_TEXT_KEY]);
    const durationMs = value[SPLASH_DURATION_KEY] ?? DEFAULT_SPLASH_DURATION_MS;
    const skippable = value[SPLASH_SKIPPABLE_KEY] ?? DEFAULT_SPLASH_SKIPPABLE;
    if (image.problem !== undefined) problems.push(image.problem);
    if (text.problem !== undefined) problems.push(text.problem);
    if (!isSplashDuration(durationMs)) {
        problems.push(`${settingLabel(SPLASH_DURATION_KEY)} must be a number of milliseconds from ${SPLASH_DURATION_LIMITS_MS.min} to ${SPLASH_DURATION_LIMITS_MS.max}, got ${JSON.stringify(durationMs)}`);
    }
    if (typeof skippable !== "boolean") problems.push(`${settingLabel(SPLASH_SKIPPABLE_KEY)} must be true or false, got ${JSON.stringify(skippable)}`);
    if (problems.length > 0) return {problems};
    return {
        splash: {
            ...(image.image === undefined ? {} : {image: image.image}),
            ...(text.text === undefined ? {} : {text: text.text}),
            durationMs: durationMs as number,
            skippable: skippable as boolean,
        },
        problems,
    };
}

export function splashProblems(value: unknown, fileExists: ((path: string) => boolean) | undefined): CheckedSplash {
    if (value === undefined || value === NO_SPLASH) return {problems: []};
    if (value === true) return {splash: CREDIT_SPLASH, problems: []};
    if (isSplashObject(value)) return splashSettingsProblems(value, fileExists);
    const shape = `true, false or an object {${SPLASH_SETTING_KEYS.map(key => `"${key}"?`).join(", ")}}`;
    return {problems: [`"${SPLASH_MANIFEST_KEY}" must be ${shape} when present, got ${JSON.stringify(value)}`]};
}

export function showsEngineCredit(splash: ProjectSplash): boolean {
    return splash.image === undefined && splash.text === undefined;
}
