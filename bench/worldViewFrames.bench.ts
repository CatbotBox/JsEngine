import {BACKEND_SEPARATOR, BACKENDS_PARAMETER, SECONDS_PARAMETER, WARMUP_PARAMETER} from "./worldViewFrames/pageUrl";
import {startBenchPage} from "./worldViewFrames/benchPage";
import {FRAME_BACKENDS} from "./worldViewFrames/phases";
import {printHeader, printResult} from "./worldViewFrames/resultTable";

const DEFAULT_SECONDS = 10;
const DEFAULT_WARMUP_SECONDS = 2;
const HELP_FLAGS = ["--help", "-h"];
const USAGE = `bun bench/worldViewFrames.bench.ts [--seconds N] [--warmup N] [--backends pixels,cells,gpu]

Opens an Electron window (needs a real GPU for gpu). A nested world worker posts one frame per 60 fps tick to a
UI world worker, which draws the newest one into its own pass on its own 60 fps tick, at 1920x1080 and 1280x720:
  pixels: RGBA buffer transferred (pooled, as Scene views do) or structured-cloned, then copied row by row or drawn
          through the UI image path (SpritePixelRasterizer.blitSprite) into a PixelFramebuffer
  cells:  CellFrame buffers transferred or cloned, then written cell by cell into a ScreenBuffer (9x18 px cells)
  gpu:    WebGPU OffscreenCanvas -> transferToImageBitmap -> transfer -> copyExternalImageToTexture + a blit pass
          onto the page canvas`;

function numberFlag(name: string, fallback: number): number {
    const index = process.argv.indexOf(name);
    if (index < 0) return fallback;
    const value = Number(process.argv[index + 1]);
    if (!Number.isFinite(value) || value <= 0) throw new Error(`${name} takes a positive number`);
    return value;
}

function stringFlag(name: string, fallback: string): string {
    const index = process.argv.indexOf(name);
    return index < 0 ? fallback : process.argv[index + 1];
}

async function main(): Promise<void> {
    if (HELP_FLAGS.some(flag => process.argv.includes(flag))) {
        console.log(USAGE);
        return;
    }
    const query = new URLSearchParams({
        [SECONDS_PARAMETER]: String(numberFlag("--seconds", DEFAULT_SECONDS)),
        [WARMUP_PARAMETER]: String(numberFlag("--warmup", DEFAULT_WARMUP_SECONDS)),
        [BACKENDS_PARAMETER]: stringFlag("--backends", FRAME_BACKENDS.join(BACKEND_SEPARATOR)),
    });
    const page = await startBenchPage();
    const {ELECTRON_RUN_AS_NODE: _, ...environment} = process.env;
    const electron = require("electron") as string;
    const child = Bun.spawn([electron, page.electronMain, `--url=${page.url}?${query}`], {env: environment, stdout: "inherit", stderr: "inherit"});
    printHeader();
    try {
        for await (const message of page.messages) {
            if (message.type === "phase") printResult(message.result);
            else if (message.type === "error") throw new Error(message.message);
            else break;
        }
    } finally {
        child.kill();
        page.stop();
    }
}

main().catch(error => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
});
