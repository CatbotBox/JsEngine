import {TextColor} from "../rendering/textColor";

export interface UiWindowColors {
    readonly field: TextColor;
    readonly panel: TextColor;
    readonly raised: TextColor;
    readonly hover: TextColor;
    readonly selection: TextColor;
    readonly strongSelection: TextColor;
    readonly line: TextColor;
    readonly text: TextColor;
    readonly muted: TextColor;
    readonly disabledText: TextColor;
    readonly accent: TextColor;
    readonly warning: TextColor;
    readonly axisX: TextColor;
    readonly axisY: TextColor;
    readonly axisZ: TextColor;
    readonly dropPreview: TextColor;
}

let windowColors: UiWindowColors | undefined;

export function uiWindowColors(): UiWindowColors {
    return windowColors ??= {
        field: TextColor.hex("#05070b"),
        panel: TextColor.hex("#0c121b"),
        raised: TextColor.hex("#121a26"),
        hover: TextColor.hex("#18222f"),
        selection: TextColor.hex("#17324f"),
        strongSelection: TextColor.hex("#1f4a75"),
        line: TextColor.hex("#243041"),
        text: TextColor.hex("#d8dee9"),
        muted: TextColor.hex("#8a96a8"),
        disabledText: TextColor.hex("#6b727e"),
        accent: TextColor.hex("#4fa3f7"),
        warning: TextColor.hex("#f0c060"),
        axisX: TextColor.hex("#ff5f57"),
        axisY: TextColor.hex("#5ad65a"),
        axisZ: TextColor.hex("#4fa3f7"),
        dropPreview: TextColor.hex("#1b324b"),
    };
}
