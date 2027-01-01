type Fields = {readonly [key: string]: unknown};

const ONE_LETTER = /^.$/su;
const SHORTEST_RUN = 1;

function isFields(value: unknown): value is Fields {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isWholeFrom(least: number, value: unknown): boolean {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= least;
}

function isLetter(value: unknown): boolean {
    return typeof value === "string" && ONE_LETTER.test(value);
}

export function isTilePlace({column, row}: Fields): boolean {
    return Number.isSafeInteger(column) && Number.isSafeInteger(row);
}

export function isTileRunList(value: unknown): boolean {
    return Array.isArray(value) && value.every(run => isFields(run) && isTilePlace(run) && isWholeFrom(SHORTEST_RUN, run.length) && isLetter(run.letter) && (run.over === undefined || isLetter(run.over)));
}
