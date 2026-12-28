export const ContentCoding = {
    Brotli: "br",
    Gzip: "gzip",
} as const;

export type ContentCoding = typeof ContentCoding[keyof typeof ContentCoding];

const CODINGS_BEST_FIRST: readonly ContentCoding[] = [ContentCoding.Brotli, ContentCoding.Gzip];
const ANY_CODING = "*";
const QUALITY = /^q\s*=\s*(.*)$/;
const FULL_QUALITY = 1;

function qualityIn(parameters: readonly string[]): number {
    const stated = parameters.map(parameter => QUALITY.exec(parameter.trim())?.[1]).find(quality => quality !== undefined);
    return stated === undefined ? FULL_QUALITY : Number.parseFloat(stated);
}

export function bestAcceptedCoding(acceptEncodingOrNull: string | null): ContentCoding | undefined {
    const qualities = new Map<string, number>();
    for (const entry of (acceptEncodingOrNull ?? "").toLowerCase().split(",")) {
        const [coding, ...parameters] = entry.split(";");
        qualities.set(coding.trim(), qualityIn(parameters));
    }
    return CODINGS_BEST_FIRST.find(coding => (qualities.get(coding) ?? qualities.get(ANY_CODING) ?? 0) > 0);
}
