import type {BlueprintReportPin, BlueprintReportPinDirection} from "../../project/blueprintReportApi";

export interface BlueprintTextMeasure {
    readonly graphUnitsPerCharacter: number;
    readonly titleMarginCharacters: number;
    readonly pinLabelsMarginCharacters: number;
}

export const MIN_NODE_WIDTH = 200;
export const MAX_NODE_WIDTH = 400;

const NO_CHARACTERS = 0;

function labelLengths(pins: readonly BlueprintReportPin[], direction: BlueprintReportPinDirection): number[] {
    return pins.filter(pin => pin.direction === direction).map(pin => pin.name.length);
}

function longestLabelRow(pins: readonly BlueprintReportPin[]): number | undefined {
    const inputs = labelLengths(pins, "in"), outputs = labelLengths(pins, "out");
    const rows = Math.max(inputs.length, outputs.length);
    if (rows === 0) return undefined;
    let longest = NO_CHARACTERS;
    for (let row = 0; row < rows; row++) longest = Math.max(longest, (inputs[row] ?? NO_CHARACTERS) + (outputs[row] ?? NO_CHARACTERS));
    return longest;
}

export function nodeWidthOf(title: string, pins: readonly BlueprintReportPin[], measure: BlueprintTextMeasure): number {
    const labels = longestLabelRow(pins);
    const titleCharacters = title.length + measure.titleMarginCharacters;
    const labelCharacters = labels === undefined ? NO_CHARACTERS : labels + measure.pinLabelsMarginCharacters;
    const width = Math.max(titleCharacters, labelCharacters) * measure.graphUnitsPerCharacter;
    return Math.min(MAX_NODE_WIDTH, Math.max(MIN_NODE_WIDTH, width));
}
