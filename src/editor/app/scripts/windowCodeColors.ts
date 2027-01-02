import {TextColor} from "@jsengine/engine/rendering";
import {CodeTokenKind} from "@jsengine/engine/ui/codeArea";
import type {CodeAreaColors} from "@jsengine/engine/ui/codeArea";
import {WINDOW_COLORS} from "./windowColors";

export const WINDOW_CODE_COLORS: CodeAreaColors = {
    tokens: {
        [CodeTokenKind.Plain]: WINDOW_COLORS.text,
        [CodeTokenKind.Keyword]: TextColor.hex("#c792ea"),
        [CodeTokenKind.Type]: TextColor.hex("#7fd1b9"),
        [CodeTokenKind.Text]: TextColor.hex("#b5d98a"),
        [CodeTokenKind.Number]: TextColor.hex("#f2a272"),
        [CodeTokenKind.Comment]: TextColor.hex("#6b7a90"),
        [CodeTokenKind.Mark]: TextColor.hex("#9fb3cc"),
    },
    gutter: TextColor.hex("#4d5b70"),
    caretLine: TextColor.hex("#0d141f"),
    bracket: TextColor.hex("#2c4a6b"),
    match: TextColor.hex("#4f4420"),
    error: WINDOW_COLORS.danger,
    warning: WINDOW_COLORS.warning,
};
