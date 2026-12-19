import {mkdtempSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import type {World} from "../../src/engine/core";
import {encodePng} from "../../src/engine/assets/image/png";
import {UI_DRAW_CARET, UiDrawList} from "../../src/engine/ui/node/uiDrawList";
import {nodeDeflate} from "../../src/hosts/terminal/nodePlatform";
import {EditorAppProject} from "../../src/editor/app/scripts/editorAppProject";
import {EditorAppFieldForms} from "../../src/editor/app/scripts/fieldForms";
import {CATEGORY_KEY, GRAPH_SETTINGS_TYPE_NAME} from "../../src/editor/app/scripts/blueprintGraphSettingDetails";
import {withClip, withoutInstance, withRect, withSwappedInstances} from "../../src/backends/gpu/testing/uiGpuInstanceMutations";
import type {UiGpuInstanceWords} from "../../src/backends/gpu/testing/uiGpuInstanceMutations";
import {compareLookAlike, softCornerMaskOf, UI_LOOK_ALIKE_TOLERANCE} from "../../src/backends/gpu/testing/uiGpuLookAlike";
import type {UiLookAlikeReport} from "../../src/backends/gpu/testing/uiGpuLookAlike";
import {decodeUiGpuInstance} from "../../src/backends/gpu/testing/uiGpuReferenceRaster";
import type {DecodedUiGpuInstance} from "../../src/backends/gpu/testing/uiGpuReferenceRaster";
import {captureUiShapes, referenceImageOf} from "../../src/backends/gpu/testing/uiGpuShapeCapture";
import type {UiGpuShapeCapture} from "../../src/backends/gpu/testing/uiGpuShapeCapture";
import {bootEditor} from "../../bench/editorAppFrames/editorBoot";
import {EDITOR_SCENARIOS} from "../../bench/editorAppFrames/editorScenarios";

const SIZE = {widthPx: 1600, heightPx: 900};
const PROJECT = "demo/2d";
const GRAPH = "blueprints/playerMovement.blueprint.json";
const WORKSPACE_STEPS = 4000;
const SETTLE_STEPS = 200;
const CARET_STEPS = 50;
const FRAME_GAP_MS = 4;
const ZOOM_IN_STEPS = 2;
const SHIFT_PX = 1;
const TYPING_SCENARIO = "typing";
const NEXT = 1;
const DIFF_DIRECTORY_PREFIX = "ui-gpu-look-alike-";

let failures = 0;
let diffDirectory: string | undefined;

function log(message: string): void {
    process.stdout.write(message + "\n");
}

function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

function sleep(ms: number): Promise<void> {
    return new Promise(done => setTimeout(done, ms));
}

async function stepFor(world: World, steps: number, until: () => boolean = () => false): Promise<void> {
    for (let step = 0; step < steps && !until(); step++) {
        world.step();
        await sleep(FRAME_GAP_MS);
    }
}

function hasCaret(world: World): boolean {
    const list = world.resources.get(UiDrawList);
    for (let command = 0; command < list.count; command++) if (list.kinds[command] === UI_DRAW_CARET) return true;
    return false;
}

function showsGraphSettings(world: World): boolean {
    return [...world.resources.getOrCreate(EditorAppFieldForms).forms].some(form => form.bindingOf(GRAPH_SETTINGS_TYPE_NAME, CATEGORY_KEY) !== undefined);
}

function decoded(instances: UiGpuInstanceWords): DecodedUiGpuInstance[] {
    return Array.from({length: instances.count}, (_, index) => decodeUiGpuInstance(instances.words, index));
}

function compared(capture: UiGpuShapeCapture, instances: UiGpuInstanceWords): UiLookAlikeReport {
    const mask = softCornerMaskOf(instances.words, instances.count, capture.widthPx, capture.heightPx, UI_LOOK_ALIKE_TOLERANCE.edgeBandPx);
    return compareLookAlike(capture.expected, referenceImageOf(capture, instances), capture.widthPx, capture.heightPx, mask);
}

function writePng(name: string, capture: UiGpuShapeCapture, rgba: Uint8Array): string {
    diffDirectory ??= mkdtempSync(join(tmpdir(), DIFF_DIRECTORY_PREFIX));
    const path = join(diffDirectory, `${name.replace(/[^a-z0-9]+/gi, "-")}.png`);
    writeFileSync(path, encodePng(capture.widthPx, capture.heightPx, rgba, nodeDeflate));
    return path;
}

function statsOf(report: UiLookAlikeReport): string {
    return `exact mismatches ${report.exactMismatches}, soft pixels ${report.softPixels}, soft differing ${report.softDiffering}, `
        + `over threshold ${report.softOverThreshold} of budget ${report.softBudget}, largest soft difference ${report.largestSoftDifference}`;
}

function checkFixture(name: string, capture: UiGpuShapeCapture): void {
    const report = compared(capture, capture.instances);
    log(`     ${name}: ${capture.instances.count} instances; ${statsOf(report)}`);
    expect(capture.instances.count > 0, `${name}: the draw list has fills, borders or carets to draw on the gpu`);
    expect(report.alike, `${name}: the gpu reference raster looks like the CPU pass's fills, borders and carets`);
    if (report.alike) return;
    log(`     expected ${writePng(`${name} expected`, capture, capture.expected)}`);
    log(`     reference ${writePng(`${name} reference`, capture, referenceImageOf(capture))}`);
    log(`     diff ${writePng(`${name} diff`, capture, report.diff)}`);
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) return false;
    for (let index = 0; index < a.length; index++) if (a[index] !== b[index]) return false;
    return true;
}

function firstVisible(capture: UiGpuShapeCapture, mutations: Iterable<UiGpuInstanceWords>): UiGpuInstanceWords | undefined {
    const original = referenceImageOf(capture);
    for (const mutated of mutations) if (!sameBytes(referenceImageOf(capture, mutated), original)) return mutated;
    return undefined;
}

function* shifted(capture: UiGpuShapeCapture): Generator<UiGpuInstanceWords> {
    const {words, count} = capture.instances;
    for (const [index, {rect}] of decoded(capture.instances).entries()) {
        yield withRect(words, count, index, {...rect, left: rect.left + SHIFT_PX, right: rect.right + SHIFT_PX});
    }
}

function* dropped(capture: UiGpuShapeCapture): Generator<UiGpuInstanceWords> {
    for (let index = 0; index < capture.instances.count; index++) yield withoutInstance(capture.instances.words, capture.instances.count, index);
}

function* swapped(capture: UiGpuShapeCapture): Generator<UiGpuInstanceWords> {
    for (let index = 0; index + NEXT < capture.instances.count; index++) yield withSwappedInstances(capture.instances.words, capture.instances.count, index, index + NEXT);
}

function* unclipped(capture: UiGpuShapeCapture): Generator<UiGpuInstanceWords> {
    const frame = {left: 0, top: 0, right: capture.widthPx, bottom: capture.heightPx};
    for (const [index, {rect, clip}] of decoded(capture.instances).entries()) {
        if (rect.left < clip.left || rect.top < clip.top || rect.right > clip.right || rect.bottom > clip.bottom) {
            yield withClip(capture.instances.words, capture.instances.count, index, frame);
        }
    }
}

function checkBrokenBuild(fixture: string, name: string, capture: UiGpuShapeCapture, mutations: Iterable<UiGpuInstanceWords>): void {
    const mutated = firstVisible(capture, mutations);
    expect(mutated !== undefined, `${fixture}: a ${name} that changes the picture exists`);
    if (mutated === undefined) return;
    const report = compared(capture, mutated);
    log(`     ${fixture}, ${name}: ${statsOf(report)}`);
    expect(!report.alike, `${fixture}: a ${name} fails the comparison`);
}

async function main(): Promise<void> {
    if (process.versions.bun === undefined) {
        log("gpu UI look-alike check: skipped, opening the editor app's project needs bun");
        process.exit(0);
    }
    const {world} = await bootEditor(SIZE, PROJECT);
    const project = world.resources.getOrCreate(EditorAppProject);
    await stepFor(world, WORKSPACE_STEPS, () => project.workspace !== undefined && project.workspace.entities.length > 0);
    await stepFor(world, SETTLE_STEPS);
    checkFixture(`${PROJECT} workspace`, captureUiShapes(world));

    project.blueprints.open(GRAPH);
    await stepFor(world, SETTLE_STEPS);
    project.blueprints.canvas()?.frameAll();
    await stepFor(world, SETTLE_STEPS);
    checkFixture(`${GRAPH} framed`, captureUiShapes(world));

    const typing = EDITOR_SCENARIOS.find(scenario => scenario.name === TYPING_SCENARIO)!;
    await stepFor(world, WORKSPACE_STEPS, () => showsGraphSettings(world));
    expect(showsGraphSettings(world), "the open graph shows its settings fields");
    await typing.start(world);
    await stepFor(world, CARET_STEPS, () => hasCaret(world));
    expect(hasCaret(world), "a focused graph setting field draws a caret");
    checkFixture(`${GRAPH} typing`, captureUiShapes(world));
    await typing.stop(world);
    await stepFor(world, SETTLE_STEPS);

    project.blueprints.canvas()?.zoom.step(ZOOM_IN_STEPS);
    await stepFor(world, SETTLE_STEPS);
    const zoomed = captureUiShapes(world);
    const fixture = `${GRAPH} zoomed in`;
    checkFixture(fixture, zoomed);
    checkBrokenBuild(fixture, "command shifted by a pixel", zoomed, shifted(zoomed));
    checkBrokenBuild(fixture, "dropped command", zoomed, dropped(zoomed));
    checkBrokenBuild(fixture, "swapped pair of commands", zoomed, swapped(zoomed));
    checkBrokenBuild(fixture, "command drawn without its clip", zoomed, unclipped(zoomed));

    if (failures > 0) {
        log(`${failures} gpu UI look-alike check(s) failed`);
        process.exit(1);
    }
    log("gpu UI look-alike checks passed");
    process.exit(0);
}

main().catch(error => {
    console.error(error);
    process.exit(1);
});
