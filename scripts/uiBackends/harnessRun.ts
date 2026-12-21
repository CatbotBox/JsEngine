import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {electronEnvironment} from "../../src/toolchain/build/windowBuild";
import type {ChromiumSwitch} from "../../src/editor/desktop/webGpuSwitches";
import {UI_GPU_INSTANCE_WORDS, UI_GPU_WORD_BYTES} from "../../src/backends/gpu/ui/uiGpuInstances";
import type {UiGpuTextureSource} from "../../src/backends/gpu/ui/uiGpuBatches";
import type {EditorUiFixture} from "./editorUiFixtures";
import {
    fixtureFileOf,
    HARNESS_DIRECTORY_FLAG,
    harnessPageHtml,
    MAIN_SCRIPT_FILE,
    MANIFEST_FILE,
    NO_TEXTURE,
    PAGE_FILE,
    PAGE_SCRIPT_FILE,
    REPORT_FILE,
    resultFileOf,
} from "./harnessFiles";
import type {FallbackAdapters, HarnessFixture, HarnessReport} from "./harnessFiles";

const PAGE_ENTRY = join(__dirname, "harnessPage.ts");
const MAIN_ENTRY = join(__dirname, "harnessMain.ts");
const DIRECTORY_PREFIX = "jsengine-ui-backends-";
const NO_SANDBOX_SWITCH = "--no-sandbox";
const ELECTRON_TIMEOUT_MS = 360_000;
const OUTPUT_TAIL_CHARACTERS = 2000;

export interface AdapterAttempt {
    readonly label: string;
    readonly switches: readonly ChromiumSwitch[];
    readonly fallbackAdapters: FallbackAdapters;
}

export interface HarnessRun {
    readonly report: HarnessReport;
    readonly outputTail: string;
}

function switchArgument({name, value}: ChromiumSwitch): string {
    return value === undefined ? `--${name}` : `--${name}=${value}`;
}

async function bundled(entry: string, target: "browser" | "node"): Promise<string> {
    const result = await Bun.build({entrypoints: [entry], target, format: target === "node" ? "cjs" : "esm", external: ["electron"]});
    if (!result.success) throw new Error(`bundling ${entry} failed:\n${result.logs.map(String).join("\n")}`);
    return await result.outputs[0].text();
}

function fixtureBytesOf({capture}: EditorUiFixture): {readonly bytes: Uint8Array, readonly textures: UiGpuTextureSource[], readonly instanceTextures: number[]} {
    const textures: UiGpuTextureSource[] = [], indices = new Map<UiGpuTextureSource, number>();
    const instanceTextures = capture.instances.textures.slice(0, capture.instances.count).map(texture => {
        if (texture === undefined) return NO_TEXTURE;
        if (!indices.has(texture)) indices.set(texture, textures.push(texture) - 1);
        return indices.get(texture)!;
    });
    const words = new Uint8Array(capture.instances.words.buffer, capture.instances.words.byteOffset, capture.instances.count * UI_GPU_INSTANCE_WORDS * UI_GPU_WORD_BYTES);
    const parts = [words, capture.atlas.texels, ...textures.map(texture => texture.rgba)];
    const bytes = new Uint8Array(parts.reduce((total, part) => total + part.byteLength, 0));
    parts.reduce((offset, part) => {
        bytes.set(part, offset);
        return offset + part.byteLength;
    }, 0);
    return {bytes, textures, instanceTextures};
}

export class UiBackendHarness {
    private readonly directory = mkdtempSync(join(tmpdir(), DIRECTORY_PREFIX));
    private fixtures: HarnessFixture[] = [];

    private constructor(private readonly electron: string) {
    }

    public static async built(electron: string): Promise<UiBackendHarness> {
        const harness = new UiBackendHarness(electron);
        writeFileSync(join(harness.directory, PAGE_FILE), harnessPageHtml());
        writeFileSync(join(harness.directory, PAGE_SCRIPT_FILE), await bundled(PAGE_ENTRY, "browser"));
        writeFileSync(join(harness.directory, MAIN_SCRIPT_FILE), await bundled(MAIN_ENTRY, "node"));
        return harness;
    }

    public writeFixtures(fixtures: readonly EditorUiFixture[]): void {
        this.fixtures = fixtures.map((fixture, index) => {
            const {capture} = fixture, {bytes, textures, instanceTextures} = fixtureBytesOf(fixture), file = fixtureFileOf(index);
            writeFileSync(join(this.directory, file), bytes);
            return {
                name: fixture.name, file, widthPx: capture.widthPx, heightPx: capture.heightPx, backgroundRgb: capture.backgroundRgb,
                instanceCount: capture.instances.count, atlasSidePx: capture.atlas.sidePx,
                textures: textures.map(({sizeX, sizeY}) => ({sizeX, sizeY})), instanceTextures,
            };
        });
    }

    public async run(attempt: AdapterAttempt, displayOrNone: string | undefined, extraSwitches: readonly ChromiumSwitch[]): Promise<HarnessRun> {
        const reportFile = join(this.directory, REPORT_FILE);
        rmSync(reportFile, {force: true});
        writeFileSync(join(this.directory, MANIFEST_FILE), JSON.stringify({fixtures: this.fixtures, fallbackAdapters: attempt.fallbackAdapters}));
        const switches = [...attempt.switches, ...extraSwitches].map(switchArgument);
        const environment = displayOrNone === undefined ? electronEnvironment() : {...electronEnvironment(), DISPLAY: displayOrNone};
        const child = Bun.spawn([this.electron, join(this.directory, MAIN_SCRIPT_FILE), HARNESS_DIRECTORY_FLAG + this.directory, NO_SANDBOX_SWITCH, ...switches], {
            env: environment, stdout: "pipe", stderr: "pipe",
        });
        const timer = setTimeout(() => child.kill(), ELECTRON_TIMEOUT_MS);
        const [stdout, stderr] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
        clearTimeout(timer);
        const outputTail = `${stdout}${stderr}`.slice(-OUTPUT_TAIL_CHARACTERS);
        if (!existsSync(reportFile)) {
            const lastLine = outputTail.trimEnd().split("\n").pop() ?? "";
            return {report: {unavailableReasonOrNone: `Electron exited with ${child.exitCode} before the harness page reported: ${lastLine}`, rendered: 0, errors: []}, outputTail};
        }
        return {report: JSON.parse(readFileSync(reportFile, "utf8")) as HarnessReport, outputTail};
    }

    public drawnRgbaOf(index: number): Uint8Array {
        return new Uint8Array(readFileSync(join(this.directory, resultFileOf(index))));
    }

    public dispose(): void {
        rmSync(this.directory, {recursive: true, force: true});
    }
}
