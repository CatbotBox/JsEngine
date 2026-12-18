import {spawnSync} from "child_process";
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join, relative} from "path";
import {encodeBase64} from "../src/engine/scene/base64";
import {FILE_ICON_PICTURE_PX} from "../src/editor/app/scripts/fileIconPictureSizes";
import type {FileIconPictureSize} from "../src/editor/app/scripts/fileIconPictureSizes";
import {BUILT_IN_PICTURES} from "../src/editor/model/fileTypePictures";
import {REPO_ROOT} from "../src/toolchain/repoPaths";

const LUCIDE_VERSION = "1.94.0";
const LUCIDE_PACKAGE_URL = `https://unpkg.com/lucide-static@${LUCIDE_VERSION}`;
const MAGICK = "magick";
const ASSET_DIRECTORY = join(REPO_ROOT, "assets", "editor", "fileIcons");
const MODULE_FILE = join(REPO_ROOT, "src", "editor", "app", "scripts", "fileIconPictureAlphas.ts");
const LUCIDE_VIEWBOX_PX = 24;
const SVG_PX_PER_INCH = 96;
const SUPERSAMPLES_PER_PX = 8;
const RECURSIVE_REMOVAL = {recursive: true, force: true};
const NESTED_CREATION = {recursive: true};
const UTF8 = "utf8";
const INDENT = "    ";
const SIZES = Object.keys(FILE_ICON_PICTURE_PX) as FileIconPictureSize[];
const SVG_COMMENTS = /<!--[\s\S]*?-->/g;
const CURRENT_COLOR_STROKE = /stroke="currentColor"/g;
const CURRENT_COLOR_FILL = /fill="currentColor"/g;
const WHITE_STROKE = `stroke="white" stroke-opacity="1"`;
const WHITE_FILL = `fill="white" fill-opacity="1"`;

async function fetchedText(url: string): Promise<string> {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    return await response.text();
}

function whiteSvgOf(svg: string): string {
    return svg.replace(SVG_COMMENTS, "").replace(CURRENT_COLOR_STROKE, WHITE_STROKE).replace(CURRENT_COLOR_FILL, WHITE_FILL).trim();
}

function magick(args: readonly string[]): Buffer {
    const result = spawnSync(MAGICK, args, {maxBuffer: Number.MAX_SAFE_INTEGER});
    if (result.status !== 0) throw new Error(`${MAGICK} ${args.join(" ")}: ${result.stderr?.toString(UTF8) ?? result.error?.message}`);
    return result.stdout;
}

function rasterized(svgFile: string, pngFile: string, sizePx: number): Uint8Array {
    const density = sizePx * SUPERSAMPLES_PER_PX * SVG_PX_PER_INCH / LUCIDE_VIEWBOX_PX;
    magick([
        "-background", "none", "-density", String(density), svgFile,
        "-filter", "Box", "-resize", `${sizePx}x${sizePx}`, "-fill", "white", "-colorize", "100",
        "-strip", "-define", "png:exclude-chunks=date,time", `PNG32:${pngFile}`,
    ]);
    const alphas = new Uint8Array(magick([pngFile, "-alpha", "extract", "-depth", "8", "GRAY:-"]));
    if (alphas.length !== sizePx * sizePx) throw new Error(`${pngFile}: expected ${sizePx * sizePx} alpha bytes, got ${alphas.length}`);
    return alphas;
}

function moduleText(alphas: ReadonlyMap<FileIconPictureSize, ReadonlyMap<string, Uint8Array>>): string {
    const sizeBlocks = SIZES.map(size => {
        const entries = [...alphas.get(size)!].map(([name, bytes]) => `${INDENT}${INDENT}"${name}": "${encodeBase64(bytes)}",`);
        return `${INDENT}${size}: {\n${entries.join("\n")}\n${INDENT}},`;
    });
    return [
        `import type {FileIconPictureSize} from "./fileIconPictureSizes";`,
        "",
        "export const FILE_ICON_PICTURE_ALPHAS: Readonly<Record<FileIconPictureSize, Readonly<Record<string, string>>>> = {",
        ...sizeBlocks,
        "};",
        "",
    ].join("\n");
}

async function main(): Promise<void> {
    const work = mkdtempSync(join(tmpdir(), "file-icon-pictures-"));
    try {
        rmSync(ASSET_DIRECTORY, RECURSIVE_REMOVAL);
        for (const size of SIZES) mkdirSync(join(ASSET_DIRECTORY, String(FILE_ICON_PICTURE_PX[size])), NESTED_CREATION);
        writeFileSync(join(ASSET_DIRECTORY, "LICENSE"), await fetchedText(`${LUCIDE_PACKAGE_URL}/LICENSE`));
        const alphas = new Map(SIZES.map(size => [size, new Map<string, Uint8Array>()]));
        for (const name of BUILT_IN_PICTURES) {
            const svgFile = join(work, `${name}.svg`);
            writeFileSync(svgFile, whiteSvgOf(await fetchedText(`${LUCIDE_PACKAGE_URL}/icons/${name}.svg`)));
            for (const size of SIZES) {
                const sizePx = FILE_ICON_PICTURE_PX[size];
                alphas.get(size)!.set(name, rasterized(svgFile, join(ASSET_DIRECTORY, String(sizePx), `${name}.png`), sizePx));
            }
        }
        writeFileSync(MODULE_FILE, moduleText(alphas));
        console.log(`${BUILT_IN_PICTURES.length} Lucide ${LUCIDE_VERSION} pictures in ${relative(REPO_ROOT, ASSET_DIRECTORY)} and ${relative(REPO_ROOT, MODULE_FILE)}`);
    } finally {
        rmSync(work, RECURSIVE_REMOVAL);
    }
}

await main();
