import {appendFileSync, existsSync, readFileSync} from "fs";

export const SKIPS_FILE_VARIABLE = "JSENGINE_INTEGRATION_SKIPS_FILE";

export interface IntegrationSkip {
    readonly partOrNullForWholeFile: string | null;
    readonly reason: string;
}

export function recordSkip(skip: IntegrationSkip): void {
    const file = process.env[SKIPS_FILE_VARIABLE];
    if (file !== undefined) appendFileSync(file, `${JSON.stringify(skip)}\n`);
}

export function recordedSkips(file: string): IntegrationSkip[] {
    if (!existsSync(file)) return [];
    return readFileSync(file, "utf8").split("\n").filter(line => line.length > 0).map(line => JSON.parse(line) as IntegrationSkip);
}
