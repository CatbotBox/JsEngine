import {normalizeProjectPath} from "../projectFiles";

export interface CodePosition {
    readonly line: number;
    readonly column: number;
}

export interface CodeFilePlace extends CodePosition {
    readonly path: string;
}

export interface CodeProblem extends CodeFilePlace {
    readonly message: string;
}

const PROBLEM_LINE = /^\s*(.+?\.[cm]?[jt]sx?):(\d+)(?::(\d+))?:?\s+(.+)$/;
const PLACE_IN_TEXT = /(?:^|[\s("'])((?:[^\s()"':]+\/)*[^\s()"':/]+\.[cm]?[jt]sx?):(\d+)(?::(\d+))?/;

function countedFromZero(text: string | undefined): number {
    return Math.max(0, Number(text ?? 1) - 1);
}

function placeOf(path: string, line: string, column: string | undefined): CodeFilePlace {
    return {path: normalizeProjectPath(path), line: countedFromZero(line), column: countedFromZero(column)};
}

export function codeProblemOf(text: string): CodeProblem | undefined {
    const [firstLine] = text.split("\n"), match = PROBLEM_LINE.exec(firstLine);
    return match === null ? undefined : {...placeOf(match[1], match[2], match[3]), message: match[4]};
}

export function codePlacesIn(text: string): CodeFilePlace[] {
    const problem = codeProblemOf(text), match = PLACE_IN_TEXT.exec(text);
    return [...problem === undefined ? [] : [problem], ...match === null ? [] : [placeOf(match[1], match[2], match[3])]];
}
