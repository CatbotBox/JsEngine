import {Ansi} from "../src/hosts/terminal/ansi/ansiEncoding";
import {bench} from "./microBench";

let sink = 0;

const FULLSCREEN_MIN_PIXELS = 5000;
const FULLSCREEN_ITERS = 300;
const SPRITE_ITERS = 20000;
const ANSI_COLOUR_CYCLE = 250;
const CHAR_CODE_A = 65;
const ALPHABET_LETTERS = 26;

const CSI_RE = /\x1B\[[0-9;]*m/y;

function splitAlloc(line: string, transparentChar: string | undefined): (string | undefined)[] {
    const ESC = "\x1b";
    const out: (string | undefined)[] = [];
    let i = 0, carry = "";
    while (i < line.length) {
        const ch = line[i];
        if (ch === ESC) {
            CSI_RE.lastIndex = i;
            const m = CSI_RE.exec(line);
            if (m) { carry += m[0]; i += m[0].length; continue; }
            carry += ch; i++; continue;
        }
        if (ch === transparentChar) out.push(undefined);
        else out.push(Ansi.control.reset + carry + ch + Ansi.control.reset);
        i++;
    }
    return out;
}

function splitInto(out: (string | undefined)[], line: string, transparentChar: string | undefined): void {
    const ESC = "\x1b";
    let i = 0, carry = "", n = 0;
    while (i < line.length) {
        const ch = line[i];
        if (ch === ESC) {
            CSI_RE.lastIndex = i;
            const m = CSI_RE.exec(line);
            if (m) { carry += m[0]; i += m[0].length; continue; }
            carry += ch; i++; continue;
        }
        if (ch === transparentChar) out[n++] = undefined;
        else out[n++] = Ansi.control.reset + carry + ch + Ansi.control.reset;
        i++;
    }
    out.length = n;
}

function makeImage(w: number, h: number, ansiEvery: number): string[] {
    const rows: string[] = [];
    for (let y = 0; y < h; y++) {
        let s = "";
        for (let x = 0; x < w; x++) {
            if (ansiEvery > 0 && x % ansiEvery === 0) s += "\x1b[38;5;" + (x % ANSI_COLOUR_CYCLE) + "m";
            s += String.fromCharCode(CHAR_CODE_A + ((x + y) % ALPHABET_LETTERS));
        }
        rows.push(s);
    }
    return rows;
}

function textSpriteBench() {
    console.log("\nB. TextSprite.recalculatePixels: allocate rows vs reuse rows");
    console.log("   Runs on every `image` assignment — once per entity per frame for a");
    console.log("   colour fade, which is exactly CASCADE 1 in boundsCascade.bench.\n");

    for (const [w, h, ansiEvery, label] of [
        [20, 5, 0, "20x5 sprite, no ansi"],
        [20, 5, 4, "20x5 sprite, ansi-heavy"],
        [240, 64, 0, "240x64 fullscreen, no ansi"],
        [240, 64, 8, "240x64 fullscreen, ansi-heavy"],
    ] as [number, number, number, string][]) {
        const img = makeImage(w, h, ansiEvery);
        const iters = w * h > FULLSCREEN_MIN_PIXELS ? FULLSCREEN_ITERS : SPRITE_ITERS;
        console.log(" " + label);

        const pixelsA: (string | undefined)[][] = [];
        const a = bench("alloc a row per row", iters, () => {
            pixelsA.length = img.length;
            for (let r = 0; r < img.length; r++) pixelsA[r] = splitAlloc(img[r], " ");
            sink += pixelsA.length;
        });

        const pixelsB: (string | undefined)[][] = [];
        const b = bench("reuse rows (out-param)", iters, () => {
            const prev = pixelsB.length;
            pixelsB.length = img.length;
            for (let r = prev; r < img.length; r++) pixelsB[r] = [];
            for (let r = 0; r < img.length; r++) splitInto(pixelsB[r], img[r], " ");
            sink += pixelsB.length;
        });
        console.log("   -> " + (a / b).toFixed(2) + "x  (>1 means reuse wins)\n");
    }
}

textSpriteBench();
console.log("sink=" + sink);
