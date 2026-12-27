import {Color} from "../rendering/color";

export const ENGINE_MARK_ROWS: readonly string[] = [
    "................",
    "...r........m...",
    "..rrr..yy..mmm..",
    "...r........m...",
    ".......yy.......",
    ".d.....ww.......",
    "......cwwc....d.",
    ".....ccwwcc.....",
    "....cccwwccc....",
    "....cc.oo.cc....",
    ".......ff.......",
    "...m........r...",
    "..mmm......rrr..",
    "...m........r...",
    "......d.........",
    "................",
];

export const ENGINE_MARK_COLORS: Readonly<Record<string, Color>> = {
    c: Color.hex("#39c6ff"),
    w: Color.hex("#e6f9ff"),
    y: Color.hex("#ffe066"),
    o: Color.hex("#ff8c32"),
    f: Color.hex("#b0461e"),
    r: Color.hex("#ff4d6a"),
    m: Color.hex("#c45cff"),
    d: Color.hex("#8a3550"),
};
