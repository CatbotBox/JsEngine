import type {BlueprintReportPin, BlueprintReportPinDirection} from "../../project/blueprintReportApi";

export interface BlueprintTextMeasure {
    readonly graphUnitsPerCharacter: number;
    readonly titleMarginCharacters: number;
    readonly pinLabelsMarginCharacters: number;
}

export const MIN_NODE_WIDTH = 200;
export const MAX_NODE_WIDTH = 400;

export type BlueprintLiteralCharacters = (input: BlueprintReportPin) => number;

const NO_CHARACTERS = 0;
const NO_LITERALS: BlueprintLiteralCharacters = () => NO_CHARACTERS;
const NO_SETTING_ROWS: readonly number[] = [];

function labelLengths(pins: readonly BlueprintReportPin[], direction: BlueprintReportPinDirection, literalCharacters: BlueprintLiteralCharacters): number[] {
    return pins.filter(pin => pin.direction === direction).map(pin => pin.name.length + (direction === "in" ? literalCharacters(pin) : NO_CHARACTERS));
}

function longestLabelRow(pins: readonly BlueprintReportPin[], literalCharacters: BlueprintLiteralCharacters): number | undefined {
    const inputs = labelLengths(pins, "in", literalCharacters), outputs = labelLengths(pins, "out", literalCharacters);
    const rows = Math.max(inputs.length, outputs.length);
    if (rows === 0) return undefined;
    let longest = NO_CHARACTERS;
    for (let row = 0; row < rows; row++) longest = Math.max(longest, (inputs[row] ?? NO_CHARACTERS) + (outputs[row] ?? NO_CHARACTERS));
    return longest;
}

function longestRow(pins: readonly BlueprintReportPin[], literalCharacters: BlueprintLiteralCharacters, settingRowCharacters: readonly number[]): number | undefined {
    const labels = longestLabelRow(pins, literalCharacters);
    if (settingRowCharacters.length === 0) return labels;
    return Math.max(labels ?? NO_CHARACTERS, ...settingRowCharacters);
}

export function nodeWidthOf(title: string, pins: readonly BlueprintReportPin[], measure: BlueprintTextMeasure, literalCharacters: BlueprintLiteralCharacters = NO_LITERALS, settingRowCharacters: readonly number[] = NO_SETTING_ROWS): number {
    const labels = longestRow(pins, literalCharacters, settingRowCharacters);
    const titleCharacters = title.length + measure.titleMarginCharacters;
    const labelCharacters = labels === undefined ? NO_CHARACTERS : labels + measure.pinLabelsMarginCharacters;
    const width = Math.max(titleCharacters, labelCharacters) * measure.graphUnitsPerCharacter;
    return Math.min(MAX_NODE_WIDTH, Math.max(MIN_NODE_WIDTH, width));
}
