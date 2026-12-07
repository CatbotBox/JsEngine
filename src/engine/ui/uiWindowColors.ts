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
        field: TextColor.packedRgb(0x05070b),
        panel: TextColor.packedRgb(0x0c121b),
        raised: TextColor.packedRgb(0x121a26),
        hover: TextColor.packedRgb(0x18222f),
        selection: TextColor.packedRgb(0x17324f),
        strongSelection: TextColor.packedRgb(0x1f4a75),
        line: TextColor.packedRgb(0x243041),
        text: TextColor.packedRgb(0xd8dee9),
        muted: TextColor.packedRgb(0x8a96a8),
        disabledText: TextColor.packedRgb(0x6b727e),
        accent: TextColor.packedRgb(0x4fa3f7),
        warning: TextColor.packedRgb(0xf0c060),
        axisX: TextColor.packedRgb(0xff5f57),
        axisY: TextColor.packedRgb(0x5ad65a),
        axisZ: TextColor.packedRgb(0x4fa3f7),
        dropPreview: TextColor.packedRgb(0x1b324b),
    };
}
