const FIRST_PRINTABLE_CODE_POINT = 0x20;
const DELETE_CODE_POINT = 0x7F;
const FIRST_CODE_POINT_AFTER_C1_CONTROLS = 0xA0;
const MAX_CODE_POINT = 0x10FFFF;
const REPLACEMENT_CHARACTER = "�";

export function glyphText(codePoint: number): string {
    if (codePoint < FIRST_PRINTABLE_CODE_POINT
        || (codePoint >= DELETE_CODE_POINT && codePoint < FIRST_CODE_POINT_AFTER_C1_CONTROLS)
        || codePoint > MAX_CODE_POINT) {
        return REPLACEMENT_CHARACTER;
    }
    return String.fromCodePoint(codePoint);
}
