import {mkdtempSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import type {World} from "../../src/engine/core";
import {encodePng} from "../../src/engine/assets/image/png";
import {CHANNEL_MAX} from "../../src/engine/rendering/packedRgb";
import {HostGlyphSource} from "../../src/engine/rendering/text/hostGlyphSource";
import {PixelFontGlyphSource} from "../../src/engine/rendering/text/pixelFontGlyphSource";
import {BarGlyphCanvas} from "../../src/engine/testing/barGlyphCanvas";
import {UI_DRAW_CARET, UI_DRAW_FONT_TEXT, UiDrawList} from "../../src/engine/ui/node/uiDrawList";
import {nodeDeflate} from "../../src/hosts/terminal/nodePlatform";
import {EditorAppProject} from "../../src/editor/app/scripts/editorAppProject";
import {EditorAppFieldForms} from "../../src/editor/app/scripts/fieldForms";
import {CATEGORY_KEY, GRAPH_SETTINGS_TYPE_NAME} from "../../src/editor/app/scripts/blueprintGraphSettingDetails";
import type {BlueprintCanvasZoom} from "../../src/editor/model/blueprints/blueprintCanvasZoom";
import {PixelFramebuffer} from "../../src/backends/pixels/pixelFramebuffer";
import {selectedUiGlyphSource} from "../../src/backends/pixels/uiGlyphPlacement";
import {UI_GLYPH_ATLAS_FIRST_SIDE_PX} from "../../src/backends/gpu/ui/uiGlyphAtlas";
import {UiGpuInstanceBuilder} from "../../src/backends/gpu/ui/uiGpuInstanceBuilder";
import {UI_GPU_GLYPH, uiGpuColorOf} from "../../src/backends/gpu/ui/uiGpuInstances";
import {UiGpuAtlasMirror} from "../../src/backends/gpu/testing/uiGpuAtlasMirror";
import {withClip, withColor, withoutInstance, withRect, withSwappedInstances} from "../../src/backends/gpu/testing/uiGpuInstanceMutations";
import type {UiGpuInstanceWords} from "../../src/backends/gpu/testing/uiGpuInstanceMutations";
import {decodeUiGpuInstance} from "../../src/backends/gpu/testing/uiGpuReferenceRaster";
import type {DecodedUiGpuInstance} from "../../src/backends/gpu/testing/uiGpuReferenceRaster";
import {captureUiGpuFrame, lookAlikeReportOf, referenceImageOf} from "../../src/backends/gpu/testing/uiGpuFrameCapture";
import type {UiGpuFrameCapture, UiGpuFrameReport} from "../../src/backends/gpu/testing/uiGpuFrameCapture";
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
const ZOOM_IN = 1;
const ZOOM_OUT = -1;
const SHIFT_PX = 1;
const WRONG_RGB = 0x123456;
const BYTES_PER_MEBIBYTE = 1024 * 1024;
const ATLAS_MEMORY_GATE_MEBIBYTES = 4;
const PERCENT = 100;
const NO_BYTES = 0;
const TYPING_SCENARIO = "typing";
const NEXT = 1;
const DIFF_DIRECTORY_PREFIX = "ui-gpu-look-alike-";

type InstanceFilter = (instance: DecodedUiGpuInstance) => boolean;

const isGlyph: InstanceFilter = instance => instance.kind === UI_GPU_GLYPH;
const isShape: InstanceFilter = instance => instance.kind !== UI_GPU_GLYPH;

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

function hasCommand(world: World, kind: number): boolean {
    const list = world.resources.get(UiDrawList);
    for (let command = 0; command < list.count; command++) if (list.kinds[command] === kind) return true;
    return false;
}

function showsGraphSettings(world: World): boolean {
    return [...world.resources.getOrCreate(EditorAppFieldForms).forms].some(form => form.bindingOf(GRAPH_SETTINGS_TYPE_NAME, CATEGORY_KEY) !== undefined);
}

function decoded(instances: UiGpuInstanceWords): DecodedUiGpuInstance[] {
    return Array.from({length: instances.count}, (_, index) => decodeUiGpuInstance(instances.words, index));
}

function writePng(name: string, capture: UiGpuFrameCapture, rgba: Uint8Array): string {
    diffDirectory ??= mkdtempSync(join(tmpdir(), DIFF_DIRECTORY_PREFIX));
    const path = join(diffDirectory, `${name.replace(/[^a-z0-9]+/gi, "-")}.png`);
    writeFileSync(path, encodePng(capture.widthPx, capture.heightPx, rgba, nodeDeflate));
    return path;
}

function statsOf({pixels, ink}: UiGpuFrameReport): string {
    return `exact mismatches ${pixels.exactMismatches}, soft pixels ${pixels.softPixels}, soft differing ${pixels.softDiffering}, `
        + `over threshold ${pixels.softOverThreshold} of budget ${pixels.softBudget}, largest soft difference ${pixels.largestSoftDifference}; `
        + `ink cells ${ink.inkCells}, ink mismatches ${ink.inkMismatches}, largest ink difference ${(ink.largestInkFraction * PERCENT).toFixed(1)}%`;
}

function atlasStatsOf({glyphAtlas}: UiGpuFrameCapture): string {
    return `atlas ${glyphAtlas.glyphCount} glyphs, ${glyphAtlas.uploadedBytes} bytes uploaded, ${glyphAtlas.usedHeightPx} of ${glyphAtlas.sidePx} rows used`;
}

function checkFixture(name: string, capture: UiGpuFrameCapture): void {
    const report = lookAlikeReportOf(capture), glyphs = decoded(capture.instances).filter(isGlyph).length;
    log(`     ${name}: ${capture.instances.count} instances, ${glyphs} glyphs; ${atlasStatsOf(capture)}; ${statsOf(report)}`);
    expect(capture.instances.count > glyphs, `${name}: the draw list has fills, borders or carets to draw on the gpu`);
    expect(glyphs > 0, `${name}: the draw list has text to draw on the gpu`);
    expect(report.pixels.alike, `${name}: the gpu reference raster looks like the CPU pass's fills, borders, carets and text`);
    expect(report.ink.inkMismatches === 0, `${name}: every glyph's ink matches the CPU pass's`);
    if (report.alike) return;
    log(`     expected ${writePng(`${name} expected`, capture, capture.expected)}`);
    log(`     reference ${writePng(`${name} reference`, capture, referenceImageOf(capture))}`);
    log(`     diff ${writePng(`${name} diff`, capture, report.pixels.diff)}`);
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) return false;
    for (let index = 0; index < a.length; index++) if (a[index] !== b[index]) return false;
    return true;
}

function firstVisible(capture: UiGpuFrameCapture, mutations: Iterable<UiGpuInstanceWords>): UiGpuInstanceWords | undefined {
    const original = referenceImageOf(capture);
    for (const mutated of mutations) if (!sameBytes(referenceImageOf(capture, mutated), original)) return mutated;
    return undefined;
}

function* shifted(capture: UiGpuFrameCapture, filter: InstanceFilter): Generator<UiGpuInstanceWords> {
    const {words, count} = capture.instances;
    for (const [index, instance] of decoded(capture.instances).entries()) {
        const rect = instance.rect;
        if (filter(instance)) yield withRect(words, count, index, {...rect, left: rect.left + SHIFT_PX, right: rect.right + SHIFT_PX});
    }
}

function* dropped(capture: UiGpuFrameCapture, filter: InstanceFilter): Generator<UiGpuInstanceWords> {
    const {words, count} = capture.instances;
    for (const [index, instance] of decoded(capture.instances).entries()) if (filter(instance)) yield withoutInstance(words, count, index);
}

function* swapped(capture: UiGpuFrameCapture, filter: InstanceFilter): Generator<UiGpuInstanceWords> {
    const {words, count} = capture.instances, instances = decoded(capture.instances);
    for (let index = 0; index + NEXT < count; index++) {
        if (filter(instances[index]) && filter(instances[index + NEXT])) yield withSwappedInstances(words, count, index, index + NEXT);
    }
}

function* recolored(capture: UiGpuFrameCapture, filter: InstanceFilter): Generator<UiGpuInstanceWords> {
    const {words, count} = capture.instances, color = uiGpuColorOf(WRONG_RGB, CHANNEL_MAX);
    for (const [index, instance] of decoded(capture.instances).entries()) if (filter(instance)) yield withColor(words, count, index, color);
}

function* unclipped(capture: UiGpuFrameCapture, filter: InstanceFilter): Generator<UiGpuInstanceWords> {
    const frame = {left: 0, top: 0, right: capture.widthPx, bottom: capture.heightPx};
    for (const [index, instance] of decoded(capture.instances).entries()) {
        const {rect, clip} = instance;
        if (filter(instance) && (rect.left < clip.left || rect.top < clip.top || rect.right > clip.right || rect.bottom > clip.bottom)) {
            yield withClip(capture.instances.words, capture.instances.count, index, frame);
        }
    }
}

function checkBrokenBuild(fixture: string, name: string, capture: UiGpuFrameCapture, mutations: Iterable<UiGpuInstanceWords>): void {
    const mutated = firstVisible(capture, mutations);
    expect(mutated !== undefined, `${fixture}: a ${name} that changes the picture exists`);
    if (mutated === undefined) return;
    const report = lookAlikeReportOf(capture, mutated);
    log(`     ${fixture}, ${name}: ${statsOf(report)}`);
    expect(!report.alike, `${fixture}: a ${name} fails the comparison`);
}

async function checkZoomSweep(world: World, zoom: BlueprintCanvasZoom): Promise<void> {
    const builder = new UiGpuInstanceBuilder(), atlas = builder.atlas, mirror = new UiGpuAtlasMirror();
    const glyphSource = selectedUiGlyphSource(world, new PixelFontGlyphSource()), framebuffer = world.resources.get(PixelFramebuffer);
    const buildFrame = () => builder.build(world.resources.get(UiDrawList), framebuffer.widthPx, framebuffer.heightPx, framebuffer.pixelsPerScreenUnitX, glyphSource);
    while (zoom.canStep(ZOOM_OUT)) {
        zoom.step(ZOOM_OUT);
        await stepFor(world, SETTLE_STEPS);
    }
    let largestTextureBytes = NO_BYTES;
    for (;;) {
        const capture = captureUiGpuFrame(world);
        checkFixture(`${GRAPH} at zoom ${zoom.level}`, capture);
        const addedBefore = atlas.addedGlyphs, bytesBefore = mirror.uploadedBytes;
        buildFrame();
        mirror.mirror(atlas);
        log(`     zoom ${zoom.level}: ${atlas.addedGlyphs - addedBefore} glyphs added, ${mirror.uploadedBytes - bytesBefore} bytes uploaded; `
            + `sweep atlas ${atlas.glyphCount} glyphs, ${atlas.usedHeightPx} of ${atlas.sidePx} rows used, ${atlas.evictions} evictions`);
        largestTextureBytes = Math.max(largestTextureBytes, atlas.textureBytes);
        if (!zoom.canStep(ZOOM_IN)) break;
        zoom.step(ZOOM_IN);
        await stepFor(world, SETTLE_STEPS);
    }
    const bytesBefore = mirror.uploadedBytes;
    buildFrame();
    mirror.mirror(atlas);
    expect(mirror.uploadedBytes === bytesBefore, "a steady frame after the zoom sweep uploads no glyphs");
    expect(atlas.sidePx === UI_GLYPH_ATLAS_FIRST_SIDE_PX && atlas.evictions === 0, `the glyph atlas stays ${UI_GLYPH_ATLAS_FIRST_SIDE_PX}x${UI_GLYPH_ATLAS_FIRST_SIDE_PX} without evicting across the zoom sweep`);
    expect(largestTextureBytes <= ATLAS_MEMORY_GATE_MEBIBYTES * BYTES_PER_MEBIBYTE, `the glyph atlas stays within ${ATLAS_MEMORY_GATE_MEBIBYTES} MiB across the zoom sweep`);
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
    checkFixture(`${PROJECT} workspace`, captureUiGpuFrame(world));

    project.blueprints.open(GRAPH);
    await stepFor(world, SETTLE_STEPS);
    project.blueprints.canvas()?.frameAll();
    await stepFor(world, SETTLE_STEPS);
    checkFixture(`${GRAPH} framed`, captureUiGpuFrame(world));

    const typing = EDITOR_SCENARIOS.find(scenario => scenario.name === TYPING_SCENARIO)!;
    await stepFor(world, WORKSPACE_STEPS, () => showsGraphSettings(world));
    expect(showsGraphSettings(world), "the open graph shows its settings fields");
    await typing.start(world);
    await stepFor(world, CARET_STEPS, () => hasCommand(world, UI_DRAW_CARET));
    expect(hasCommand(world, UI_DRAW_CARET), "a focused graph setting field draws a caret");
    checkFixture(`${GRAPH} typing`, captureUiGpuFrame(world));
    await typing.stop(world);
    await stepFor(world, SETTLE_STEPS);

    const zoom = project.blueprints.canvas()!.zoom;
    zoom.step(ZOOM_IN_STEPS);
    await stepFor(world, SETTLE_STEPS);
    const zoomed = captureUiGpuFrame(world);
    const fixture = `${GRAPH} zoomed in`;
    checkFixture(fixture, zoomed);
    checkBrokenBuild(fixture, "command shifted by a pixel", zoomed, shifted(zoomed, isShape));
    checkBrokenBuild(fixture, "dropped command", zoomed, dropped(zoomed, isShape));
    checkBrokenBuild(fixture, "swapped pair of commands", zoomed, swapped(zoomed, isShape));
    checkBrokenBuild(fixture, "command drawn without its clip", zoomed, unclipped(zoomed, isShape));
    checkBrokenBuild(fixture, "dropped glyph", zoomed, dropped(zoomed, isGlyph));
    checkBrokenBuild(fixture, "glyph shifted by a pixel", zoomed, shifted(zoomed, isGlyph));
    checkBrokenBuild(fixture, "glyph in the wrong colour", zoomed, recolored(zoomed, isGlyph));
    checkBrokenBuild(fixture, "glyph drawn without its clip", zoomed, unclipped(zoomed, isGlyph));

    await checkZoomSweep(world, zoom);

    project.blueprints.canvas()?.frameAll();
    world.resources.insert(new HostGlyphSource(new PixelFontGlyphSource(), new BarGlyphCanvas().create));
    await stepFor(world, SETTLE_STEPS);
    expect(hasCommand(world, UI_DRAW_FONT_TEXT), "with a canvas font the editor draws font text");
    checkFixture(`${GRAPH} with a canvas font`, captureUiGpuFrame(world));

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
