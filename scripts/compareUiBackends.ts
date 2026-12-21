import {mkdtempSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {encodePng} from "../src/engine/assets/image/png";
import {nodeDeflate} from "../src/hosts/terminal/nodePlatform";
import {EXIT_USAGE} from "../src/toolchain/cliArguments";
import {webGpuSwitchesFor} from "../src/editor/desktop/webGpuSwitches";
import type {ChromiumSwitch} from "../src/editor/desktop/webGpuSwitches";
import {lookAlikeReportOfImage, referenceImageOf} from "../src/backends/gpu/testing/uiGpuFrameCapture";
import type {UiGpuFrameCapture, UiGpuFrameReport} from "../src/backends/gpu/testing/uiGpuFrameCapture";
import {captureEditorUiFixtures} from "./uiBackends/editorUiFixtures";
import type {EditorUiFixture} from "./uiBackends/editorUiFixtures";
import {FallbackAdapters} from "./uiBackends/harnessFiles";
import type {HarnessAdapter} from "./uiBackends/harnessFiles";
import {UiBackendHarness} from "./uiBackends/harnessRun";
import type {AdapterAttempt} from "./uiBackends/harnessRun";
import {xDisplayFor} from "./uiBackends/xDisplay";

const EXIT_SUCCESS = 0;
const EXIT_FAILURE = 1;
const ADAPTER_FLAG_PREFIX = "--adapter=";
const CHROMIUM_SWITCH_FLAG_PREFIX = "--chromium-switch=";
const SWITCH_VALUE_SEPARATOR = "=";
const USAGE = "usage: bun scripts/compareUiBackends.ts [--adapter=hardware|swiftshader] [--chromium-switch=<name>[=<value>]]...";
const DIFF_DIRECTORY_PREFIX = "ui-backends-";
const RGBA_CHANNELS = 4;
const PERCENT = 100;
const NO_DIFFERENCE = 0;

const UNSAFE_WEBGPU: ChromiumSwitch = {name: "enable-unsafe-webgpu"};
const HARDWARE_VULKAN: AdapterAttempt = {
    label: "hardware Vulkan",
    switches: [UNSAFE_WEBGPU, {name: "ignore-gpu-blocklist"}, {name: "use-angle", value: "vulkan"}, ...webGpuSwitchesFor(process.platform)],
    fallbackAdapters: FallbackAdapters.Refused,
};
const SWIFTSHADER: AdapterAttempt = {
    label: "SwiftShader",
    switches: [UNSAFE_WEBGPU, {name: "enable-unsafe-swiftshader"}, {name: "use-angle", value: "swiftshader"}, {name: "use-webgpu-adapter", value: "swiftshader"}],
    fallbackAdapters: FallbackAdapters.Accepted,
};
const ATTEMPTS: Readonly<Record<string, readonly AdapterAttempt[]>> = {
    hardware: [HARDWARE_VULKAN],
    swiftshader: [SWIFTSHADER],
};
const DEFAULT_ATTEMPTS: readonly AdapterAttempt[] = [HARDWARE_VULKAN, SWIFTSHADER];

interface CompareOptions {
    readonly attempts: readonly AdapterAttempt[];
    readonly extraSwitches: readonly ChromiumSwitch[];
}

interface DrawnRun {
    readonly attempt: AdapterAttempt;
    readonly adapterOrNone: HarnessAdapter | undefined;
    readonly rendered: number;
    readonly errors: readonly string[];
    readonly outputTail: string;
}

interface RasterDifference {
    readonly differing: number;
    readonly largest: number;
}

let diffDirectory: string | undefined;

function log(message: string): void {
    process.stdout.write(message + "\n");
}

function switchOf(text: string): ChromiumSwitch {
    const separator = text.indexOf(SWITCH_VALUE_SEPARATOR);
    return separator < 0 ? {name: text} : {name: text.slice(0, separator), value: text.slice(separator + 1)};
}

function optionsOf(argv: readonly string[]): CompareOptions | undefined {
    let attempts = DEFAULT_ATTEMPTS;
    const extraSwitches: ChromiumSwitch[] = [];
    for (const argument of argv) {
        if (argument.startsWith(ADAPTER_FLAG_PREFIX)) {
            const chosen = ATTEMPTS[argument.slice(ADAPTER_FLAG_PREFIX.length)];
            if (chosen === undefined) return undefined;
            attempts = chosen;
        } else if (argument.startsWith(CHROMIUM_SWITCH_FLAG_PREFIX)) extraSwitches.push(switchOf(argument.slice(CHROMIUM_SWITCH_FLAG_PREFIX.length)));
        else return undefined;
    }
    return {attempts, extraSwitches};
}

function electronBinaryOrNone(): string | undefined {
    try {
        return require("electron") as string;
    } catch {
        return undefined;
    }
}

function adapterText({vendor, architecture, device, description, fallback}: HarnessAdapter): string {
    const named = [vendor, architecture, device, description].filter(part => part !== "").join(", ");
    return `${named === "" ? "an unnamed adapter" : named}${fallback ? " (fallback adapter)" : ""}`;
}

function writePng(name: string, capture: UiGpuFrameCapture, rgba: Uint8Array): string {
    diffDirectory ??= mkdtempSync(join(tmpdir(), DIFF_DIRECTORY_PREFIX));
    const path = join(diffDirectory, `${name.replace(/[^a-z0-9]+/gi, "-")}.png`);
    writeFileSync(path, encodePng(capture.widthPx, capture.heightPx, rgba, nodeDeflate));
    return path;
}

function rasterDifferenceOf(reference: Uint8Array, drawn: Uint8Array): RasterDifference {
    let differing = 0, largest = NO_DIFFERENCE;
    for (let index = 0; index < reference.length; index += RGBA_CHANNELS) {
        let pixelLargest = NO_DIFFERENCE;
        for (let channel = 0; channel < RGBA_CHANNELS; channel++) pixelLargest = Math.max(pixelLargest, Math.abs(reference[index + channel] - drawn[index + channel]));
        if (pixelLargest > NO_DIFFERENCE) differing++;
        largest = Math.max(largest, pixelLargest);
    }
    return {differing, largest};
}

function statsOf({pixels, ink, wireInk}: UiGpuFrameReport): string {
    return `exact mismatches ${pixels.exactMismatches}, rounding differing ${pixels.roundingDiffering} of ${pixels.roundingPixels} (largest ${pixels.largestRoundingDifference}), `
        + `soft over threshold ${pixels.softOverThreshold} of budget ${pixels.softBudget} (largest ${pixels.largestSoftDifference}); `
        + `ink mismatches ${ink.inkMismatches} of ${ink.inkCells} cells (largest ${(ink.largestInkFraction * PERCENT).toFixed(1)}%), `
        + `wire ink mismatches ${wireInk.inkMismatches} of ${wireInk.inkCells} (largest ${(wireInk.largestInkFraction * PERCENT).toFixed(1)}%)`;
}

function compareFixture({name, capture}: EditorUiFixture, drawn: Uint8Array): boolean {
    if (drawn.length !== capture.expected.length) {
        log(`FAIL ${name}: the gpu drew ${drawn.length} bytes, the pixels pass ${capture.expected.length}`);
        return false;
    }
    const report = lookAlikeReportOfImage(capture, drawn), reference = referenceImageOf(capture), twin = rasterDifferenceOf(reference, drawn);
    log(`${report.alike ? "ok  " : "FAIL"} ${name}: ${capture.instances.count} instances; ${statsOf(report)}; `
        + `differs from the reference raster in ${twin.differing} pixels (largest ${twin.largest})`);
    if (report.alike) return true;
    log(`     expected ${writePng(`${name} expected`, capture, capture.expected)}`);
    log(`     drawn ${writePng(`${name} drawn`, capture, drawn)}`);
    log(`     reference ${writePng(`${name} reference`, capture, reference)}`);
    log(`     diff ${writePng(`${name} diff`, capture, report.pixels.diff)}`);
    return false;
}

function unavailableReasonOf(reason: string, adapterOrNone: HarnessAdapter | undefined): string {
    return adapterOrNone === undefined ? reason : `${reason} (found ${adapterText(adapterOrNone)})`;
}

async function drawnRunOf(harness: UiBackendHarness, options: CompareOptions, displayOrNone: string | undefined): Promise<DrawnRun | undefined> {
    for (const attempt of options.attempts) {
        const {report, outputTail} = await harness.run(attempt, displayOrNone, options.extraSwitches);
        if (report.unavailableReasonOrNone === undefined) return {attempt, adapterOrNone: report.adapterOrNone, rendered: report.rendered, errors: report.errors, outputTail};
        log(`${attempt.label}: no usable WebGPU adapter: ${unavailableReasonOf(report.unavailableReasonOrNone, report.adapterOrNone)}`);
    }
    return undefined;
}

function comparedFailures(fixtures: readonly EditorUiFixture[], harness: UiBackendHarness, drawn: DrawnRun): number {
    drawn.errors.forEach(error => log(`FAIL WebGPU error: ${error}`));
    if (drawn.rendered < fixtures.length) {
        log(`FAIL the harness page drew ${drawn.rendered} of ${fixtures.length} fixtures; Electron output:\n${drawn.outputTail}`);
        return drawn.errors.length + fixtures.length - drawn.rendered;
    }
    return fixtures.filter((fixture, index) => !compareFixture(fixture, harness.drawnRgbaOf(index))).length + drawn.errors.length;
}

async function compare(options: CompareOptions, electron: string, displayOrNone: string | undefined): Promise<number> {
    const fixtures = await captureEditorUiFixtures(name => log(`     captured ${name}`));
    const harness = await UiBackendHarness.built(electron);
    try {
        harness.writeFixtures(fixtures);
        const drawn = await drawnRunOf(harness, options, displayOrNone);
        if (drawn === undefined) {
            log("gpu and pixels UI comparison: skipped, no WebGPU adapter could draw the fixtures");
            return EXIT_SUCCESS;
        }
        log(`adapter: ${drawn.attempt.label}, ${drawn.adapterOrNone === undefined ? "not named before the harness failed" : adapterText(drawn.adapterOrNone)}`);
        const failures = comparedFailures(fixtures, harness, drawn);
        if (failures > 0) {
            log(`${failures} gpu and pixels UI comparison(s) failed on ${drawn.attempt.label}`);
            return EXIT_FAILURE;
        }
        log(`gpu and pixels UI look alike in all ${fixtures.length} fixtures on ${drawn.attempt.label}`);
        return EXIT_SUCCESS;
    } finally {
        harness.dispose();
    }
}

async function main(): Promise<number> {
    const options = optionsOf(process.argv.slice(2));
    if (options === undefined) {
        log(USAGE);
        return EXIT_USAGE;
    }
    const electron = electronBinaryOrNone();
    if (electron === undefined) {
        log("gpu and pixels UI comparison: skipped, the electron package is not installed");
        return EXIT_SUCCESS;
    }
    const display = await xDisplayFor(process.env.DISPLAY);
    if ("skipReason" in display) {
        log(`gpu and pixels UI comparison: skipped, ${display.skipReason}`);
        return EXIT_SUCCESS;
    }
    log(`display: ${display.description}`);
    try {
        return await compare(options, electron, display.nameOrNone);
    } finally {
        display.stop();
    }
}

void main().then(code => process.exit(code));
