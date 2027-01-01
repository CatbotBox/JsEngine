export const WebsiteStep = {
    Code: "code",
    Files: "files",
} as const;

export type WebsiteStep = typeof WebsiteStep[keyof typeof WebsiteStep];

export interface WebsiteStepResult {
    readonly errors: readonly string[];
    readonly warnings: readonly string[];
}

export type ExportedWebsite = {readonly zip: Uint8Array, readonly warnings: readonly string[]} | {readonly errors: readonly string[]};

export const PROJECT_WEBSITE_ROUTE = "website";

function isStringList(value: unknown): value is readonly string[] {
    return Array.isArray(value) && value.every(item => typeof item === "string");
}

export function isWebsiteStep(value: unknown): value is WebsiteStep {
    return Object.values<unknown>(WebsiteStep).includes(value);
}

export function isWebsiteStepResult(value: unknown): value is WebsiteStepResult {
    return typeof value === "object" && value !== null && isStringList((value as Partial<WebsiteStepResult>).errors) && isStringList((value as Partial<WebsiteStepResult>).warnings);
}
