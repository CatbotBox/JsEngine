import {Color} from "../../../src/engine/rendering";
import type {HexColorText} from "../../../src/engine/rendering";
import {contrastOf} from "../../../docs/scripts/look/contrast";

export const LEAST_CONTRAST = 4.5;

export function contrast(first: string, second: string): number {
    return contrastOf(Color.hex(first as HexColorText), Color.hex(second as HexColorText));
}
