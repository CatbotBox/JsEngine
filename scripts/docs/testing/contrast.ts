import {contrastOf} from "../../../docs/scripts/look/contrast";

const HEX_BASE = 16;

export const LEAST_CONTRAST = 4.5;

export function contrast(first: string, second: string): number {
    return contrastOf(parseInt(first, HEX_BASE), parseInt(second, HEX_BASE));
}
