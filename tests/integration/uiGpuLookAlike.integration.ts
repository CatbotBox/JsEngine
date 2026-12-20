import {mkdtempSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {EntityQuery} from "../../src/engine/core";
import type {World} from "../../src/engine/core";
import {encodePng} from "../../src/engine/assets/image/png";
import {CHANNEL_MAX} from "../../src/engine/rendering/packedRgb";
import {DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../src/engine/rendering/textColorPalette";
import {HostGlyphSource} from "../../src/engine/rendering/text/hostGlyphSource";
import {PixelFontGlyphSource} from "../../src/engine/rendering/text/pixelFontGlyphSource";
import {BarGlyphCanvas} from "../../src/engine/testing/barGlyphCanvas";
import {UI_DRAW_CARET, UI_DRAW_FONT_TEXT, UiDrawList} from "../../src/engine/ui/node/uiDrawList";
import {UiRect} from "../../src/engine/ui/node/uiRect";
import {UiText} from "../../src/engine/ui/node/uiText";
import {nodeDeflate} from "../../src/hosts/terminal/nodePlatform";
import {EditorAppProject} from "../../src/editor/app/scripts/editorAppProject";
import {EditorAppFieldForms} from "../../src/editor/app/scripts/fieldForms";
import {CATEGORY_KEY, GRAPH_SETTINGS_TYPE_NAME} from "../../src/editor/app/scripts/blueprintGraphSettingDetails";
import {WINDOW_BLUEPRINT_LOOK} from "../../src/editor/app/scripts/windowBlueprintLook";
import type {BlueprintCanvasZoom} from "../../src/editor/model/blueprints/blueprintCanvasZoom";
import {PixelFramebuffer} from "../../src/backends/pixels/pixelFramebuffer";
import {selectedUiGlyphSource} from "../../src/backends/pixels/uiGlyphPlacement";
import {UI_GLYPH_ATLAS_FIRST_SIDE_PX} from "../../src/backends/gpu/ui/uiGlyphAtlas";
import {UI_GPU_FILL, UI_GPU_GLYPH, UI_GPU_IMAGE, UI_GPU_LINE, UI_GPU_OUTLINE, UI_GPU_ROUNDED_FILL, UI_GPU_WORLD_VIEW, uiGpuColorOf} from "../../src/backends/gpu/ui/uiGpuInstances";
import {UiGpuAtlasMirror} from "../../src/backends/gpu/testing/uiGpuAtlasMirror";
import {withClip, withColor, withInstancesMovedToEnd, withLinesShifted, withoutInstance, withRect, withSwappedInstances} from "../../src/backends/gpu/testing/uiGpuInstanceMutations";
import {slantedWireRunsOf} from "../../src/backends/gpu/testing/uiGpuLineLookAlike";
import {decodedRgbOf, decodeUiGpuInstance} from "../../src/backends/gpu/testing/uiGpuReferenceRaster";
import type {DecodedUiGpuInstance, UiGpuEdges, UiGpuInstanceWords} from "../../src/backends/gpu/testing/uiGpuReferenceRaster";
import {captureUiGpuFrame, cpuOverlayReportOf, lookAlikeReportOf, referenceImageOf, uiGpuBuilderForPixelsWorld} from "../../src/backends/gpu/testing/uiGpuFrameCapture";
import type {UiGpuFrameCapture, UiGpuFrameReport} from "../../src/backends/gpu/testing/uiGpuFrameCapture";
import {bootEditor} from "../../bench/editorAppFrames/editorBoot";
import {EDITOR_SCENARIOS} from "../../bench/editorAppFrames/editorScenarios";
import {Input, Key, NO_MODIFIERS, PointerButton} from "../../src/engine/input";
import {HALF} from "../../src/engine/math";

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
const PROJECT_PANEL_SPOT = {x: 24, y: 40.5};
const MENU_STEPS = 50;
const EDIT_MENU = "Edit";
const TEXT_COMPONENTS = {text: UiText, rect: UiRect};
const NO_INSTANCE = -1;
const NO_SHIFT_PX = 0;
const NO_INK = 0;
const GRID = WINDOW_BLUEPRINT_LOOK.gridOrNone!;
const GRID_RGBS: ReadonlySet<number> = new Set([GRID.minor, GRID.major].map(color => resolveTextColorRgb(color, DEFAULT_TEXT_FOREGROUND_RGB)));

type InstanceFilter = (instance: DecodedUiGpuInstance, index: number) => boolean;

const isGlyph: InstanceFilter = instance => instance.kind === UI_GPU_GLYPH;
const isShape: InstanceFilter = instance => instance.kind === UI_GPU_FILL || instance.kind === UI_GPU_ROUNDED_FILL || instance.kind === UI_GPU_OUTLINE;
const isLine: InstanceFilter = instance => instance.kind === UI_GPU_LINE;
const isGrid: InstanceFilter = instance => instance.kind === UI_GPU_LINE && GRID_RGBS.has(decodedRgbOf(instance.color));
const isWire: InstanceFilter = instance => instance.kind === UI_GPU_LINE && !GRID_RGBS.has(decodedRgbOf(instance.color));
const isWorldView: InstanceFilter = instance => instance.kind === UI_GPU_WORLD_VIEW;
const isSlantedWire: InstanceFilter = (instance, index) => isWire(instance, index) && instance.lineEnds.startX !== instance.lineEnds.endX && instance.lineEnds.startY !== instance.lineEnds.endY;

function isImage(capture: UiGpuFrameCapture): InstanceFilter {
    return (instance, index) => instance.kind === UI_GPU_IMAGE && !capture.paintedInstances.has(index);
}

function isPainted(capture: UiGpuFrameCapture): InstanceFilter {
    return (_, index) => capture.paintedInstances.has(index);
}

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

function statsOf({pixels, ink, wireInk}: UiGpuFrameReport): string {
    return `exact mismatches ${pixels.exactMismatches}, rounding pixels ${pixels.roundingPixels}, rounding differing ${pixels.roundingDiffering}, `
        + `largest rounding difference ${pixels.largestRoundingDifference}, soft pixels ${pixels.softPixels}, soft differing ${pixels.softDiffering}, `
        + `over threshold ${pixels.softOverThreshold} of budget ${pixels.softBudget}, largest soft difference ${pixels.largestSoftDifference}; `
        + `ink cells ${ink.inkCells}, ink mismatches ${ink.inkMismatches}, largest ink difference ${(ink.largestInkFraction * PERCENT).toFixed(1)}%; `
        + `wires ${wireInk.inkCells}, wire ink mismatches ${wireInk.inkMismatches}, largest wire ink difference ${(wireInk.largestInkFraction * PERCENT).toFixed(1)}%`;
}

function atlasStatsOf({glyphAtlas}: UiGpuFrameCapture): string {
    return `atlas ${glyphAtlas.glyphCount} glyphs, ${glyphAtlas.uploadedBytes} bytes uploaded, ${glyphAtlas.usedHeightPx} of ${glyphAtlas.sidePx} rows used`;
}

function checkFixture(name: string, capture: UiGpuFrameCapture): void {
    const report = lookAlikeReportOf(capture), instances = decoded(capture.instances);
    const glyphs = instances.filter(isGlyph).length, images = instances.filter(isImage(capture)).length, painted = capture.paintedInstances.size;
    const lines = instances.filter(isLine).length, grid = instances.filter(isGrid).length;
    log(`     ${name}: ${capture.instances.count} instances, ${glyphs} glyphs, ${images} images, ${painted} painter textures (${capture.painterRepaints} painted), `
        + `${lines} lines (${grid} grid), ${capture.batches} batches; ${atlasStatsOf(capture)}; ${statsOf(report)}`);
    expect(capture.instances.count > glyphs, `${name}: the draw list has fills, borders or carets to draw on the gpu`);
    expect(glyphs > 0, `${name}: the draw list has text to draw on the gpu`);
    expect(images > 0, `${name}: the draw list has images to draw on the gpu`);
    expect(report.pixels.alike, `${name}: the gpu reference raster looks like the CPU pass's fills, borders, carets, text, box paint, images, painters and lines`);
    expect(report.ink.inkMismatches === 0, `${name}: every glyph's ink matches the CPU pass's`);
    expect(report.wireInk.inkMismatches === 0, `${name}: every wire's ink matches the CPU pass's`);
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
    for (const [index, instance] of decoded(capture.instances).entries()) {
        const rect = instance.rect;
        if (filter(instance, index)) yield withRect(capture.instances, index, {...rect, left: rect.left + SHIFT_PX, right: rect.right + SHIFT_PX});
    }
}

function* dropped(capture: UiGpuFrameCapture, filter: InstanceFilter): Generator<UiGpuInstanceWords> {
    for (const [index, instance] of decoded(capture.instances).entries()) if (filter(instance, index)) yield withoutInstance(capture.instances, index);
}

function* swapped(capture: UiGpuFrameCapture, filter: InstanceFilter): Generator<UiGpuInstanceWords> {
    const instances = decoded(capture.instances);
    for (let index = 0; index + NEXT < instances.length; index++) {
        if (filter(instances[index], index) && filter(instances[index + NEXT], index + NEXT)) yield withSwappedInstances(capture.instances, index, index + NEXT);
    }
}

function* recolored(capture: UiGpuFrameCapture, filter: InstanceFilter): Generator<UiGpuInstanceWords> {
    const color = uiGpuColorOf(WRONG_RGB, CHANNEL_MAX);
    for (const [index, instance] of decoded(capture.instances).entries()) if (filter(instance, index)) yield withColor(capture.instances, index, color);
}

function* unclipped(capture: UiGpuFrameCapture, filter: InstanceFilter): Generator<UiGpuInstanceWords> {
    const frame = {left: 0, top: 0, right: capture.widthPx, bottom: capture.heightPx};
    for (const [index, instance] of decoded(capture.instances).entries()) {
        const {rect, clip} = instance;
        if (filter(instance, index) && (rect.left < clip.left || rect.top < clip.top || rect.right > clip.right || rect.bottom > clip.bottom)) {
            yield withClip(capture.instances, index, frame);
        }
    }
}

function inkOf({lineEnds, thicknessPx}: DecodedUiGpuInstance): number {
    return Math.hypot(lineEnds.endX - lineEnds.startX, lineEnds.endY - lineEnds.startY) * thicknessPx;
}

function* droppedHeaviestSlantedWireSegment(capture: UiGpuFrameCapture): Generator<UiGpuInstanceWords> {
    const instances = decoded(capture.instances);
    const heaviest = instances.reduce((best, instance, index) => isSlantedWire(instance, index) && (best === NO_INSTANCE || inkOf(instance) > inkOf(instances[best])) ? index : best, NO_INSTANCE);
    if (heaviest !== NO_INSTANCE) yield withoutInstance(capture.instances, heaviest);
}

function* shiftedHeaviestSlantedWire(capture: UiGpuFrameCapture): Generator<UiGpuInstanceWords> {
    const instances = decoded(capture.instances), wires = slantedWireRunsOf(capture.instances.words, capture.instances.count).filter(run => isWire(instances[run[0]], run[0]));
    const inkOfRun = (run: readonly number[]) => run.reduce((ink, index) => ink + inkOf(instances[index]), NO_INK);
    const heaviest = wires.reduce<number[] | undefined>((best, run) => best === undefined || inkOfRun(run) > inkOfRun(best) ? run : best, undefined);
    if (heaviest !== undefined) yield withLinesShifted(capture.instances, heaviest, NO_SHIFT_PX, SHIFT_PX);
}

function* worldViewsDrawnLast(capture: UiGpuFrameCapture): Generator<UiGpuInstanceWords> {
    const views = decoded(capture.instances).flatMap((instance, index) => isWorldView(instance, index) ? [index] : []);
    if (views.length > 0) yield withInstancesMovedToEnd(capture.instances, views);
}

function* gridDrawnLast(capture: UiGpuFrameCapture): Generator<UiGpuInstanceWords> {
    const grid = decoded(capture.instances).flatMap((instance, index) => isGrid(instance, index) ? [index] : []);
    if (grid.length > 0) yield withInstancesMovedToEnd(capture.instances, grid);
}

function overlaps(a: UiGpuEdges, b: UiGpuEdges): boolean {
    return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function inside(inner: UiGpuEdges, outer: UiGpuEdges): boolean {
    return inner.left >= outer.left && inner.top >= outer.top && inner.right <= outer.right && inner.bottom <= outer.bottom;
}

function coveringFillOver(capture: UiGpuFrameCapture, covered: InstanceFilter): number {
    const instances = decoded(capture.instances);
    return instances.findIndex((cover, index) => (cover.kind === UI_GPU_FILL || cover.kind === UI_GPU_ROUNDED_FILL)
        && instances.some((below, at) => at < index && covered(below, at) && overlaps(below.clip, cover.rect) && overlaps(below.rect, cover.rect))
        && instances.some((above, at) => at > index && above.kind === UI_GPU_GLYPH && inside(above.rect, cover.rect)));
}

function checkCpuOverlay(name: string, world: World): void {
    const report = cpuOverlayReportOf(world);
    log(`     ${name}, CPU overlay: ${report.overlayCommands} pixels world view commands over ${report.overlayPixels} pixels, ${report.drawnPixels} pixels drawn, ${report.strayPixels} outside them`);
    expect(report.strayPixels === 0, `${name}: with the gpu UI on, the CPU overlay draws nothing but the pixels world's world views, which the gpu UI pass draws too`);
}

function checkFrame(name: string, world: World): UiGpuFrameCapture {
    const capture = captureUiGpuFrame(world);
    checkFixture(name, capture);
    checkCpuOverlay(name, world);
    return capture;
}

function centreOfText(world: World, text: string): {readonly x: number, readonly y: number} | undefined {
    let centre: {readonly x: number, readonly y: number} | undefined;
    new EntityQuery(world, [UiText, UiRect]).stream({read: TEXT_COMPONENTS}).consume(({text: shown, rect}) => {
        if (shown.text === text && centre === undefined) centre = {x: rect.x + rect.width * HALF, y: rect.y + rect.height * HALF};
    });
    return centre;
}

async function click(world: World, at: {readonly x: number, readonly y: number}): Promise<void> {
    const input = world.resources.getOrCreate(Input);
    input.enqueue({type: "pointerMove", x: at.x, y: at.y, ...NO_MODIFIERS});
    input.enqueue({type: "pointerDown", button: PointerButton.Left, x: at.x, y: at.y, ...NO_MODIFIERS});
    input.enqueue({type: "pointerUp", button: PointerButton.Left, x: at.x, y: at.y, ...NO_MODIFIERS});
    await stepFor(world, MENU_STEPS);
}

async function pressEscape(world: World): Promise<void> {
    const input = world.resources.getOrCreate(Input);
    input.enqueue({type: "keyDown", key: Key.Escape, repeat: false, ...NO_MODIFIERS});
    input.enqueue({type: "keyUp", key: Key.Escape, ...NO_MODIFIERS});
    await stepFor(world, MENU_STEPS);
}

async function checkMenuOverWorldView(world: World): Promise<void> {
    const edit = centreOfText(world, EDIT_MENU);
    expect(edit !== undefined, `the workspace's menu bar shows the ${EDIT_MENU} menu`);
    if (edit === undefined) return;
    await click(world, edit);
    const fixture = `${PROJECT} workspace with the ${EDIT_MENU} menu open`;
    const menu = checkFrame(fixture, world);
    expect(decoded(menu.instances).some(isWorldView), `${fixture}: the Scene view is a world view instance drawn on the gpu`);
    const cover = coveringFillOver(menu, isWorldView);
    expect(cover !== NO_INSTANCE, `${fixture}: the menu covers the Scene view and holds text drawn over it`);
    expect(coveringFillOver(menu, isGlyph) !== NO_INSTANCE, `${fixture}: the menu also covers text drawn under it`);
    checkBrokenBuild(fixture, "dropped world view", menu, dropped(menu, isWorldView));
    checkBrokenBuild(fixture, "world view shifted by a pixel", menu, shifted(menu, isWorldView));
    checkBrokenBuild(fixture, "world view drawn after the menu over it", menu, worldViewsDrawnLast(menu));
    await pressEscape(world);
}

async function openContextMenu(world: World, at: {readonly x: number, readonly y: number}): Promise<void> {
    const input = world.resources.getOrCreate(Input);
    input.enqueue({type: "pointerMove", x: at.x, y: at.y, ...NO_MODIFIERS});
    input.enqueue({type: "pointerDown", button: PointerButton.Right, x: at.x, y: at.y, ...NO_MODIFIERS});
    input.enqueue({type: "pointerUp", button: PointerButton.Right, x: at.x, y: at.y, ...NO_MODIFIERS});
    await stepFor(world, MENU_STEPS);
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
    const builder = uiGpuBuilderForPixelsWorld(), atlas = builder.atlas, mirror = new UiGpuAtlasMirror();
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
    const workspace = checkFrame(`${PROJECT} workspace`, world);
    expect(decoded(workspace.instances).some(isWorldView), `${PROJECT} workspace: the world views are world view instances drawn on the gpu`);
    await checkMenuOverWorldView(world);

    project.blueprints.open(GRAPH);
    await stepFor(world, SETTLE_STEPS);
    project.blueprints.canvas()?.frameAll();
    await stepFor(world, SETTLE_STEPS);
    const framed = checkFrame(`${GRAPH} framed`, world);
    expect(framed.paintedInstances.size > 0, `${GRAPH} framed: the graph settings' checkboxes are painter textures drawn on the gpu`);
    expect(decoded(framed.instances).some(isWire), `${GRAPH} framed: the graph's wires are line instances drawn on the gpu`);

    const typing = EDITOR_SCENARIOS.find(scenario => scenario.name === TYPING_SCENARIO)!;
    await stepFor(world, WORKSPACE_STEPS, () => showsGraphSettings(world));
    expect(showsGraphSettings(world), "the open graph shows its settings fields");
    await typing.start(world);
    await stepFor(world, CARET_STEPS, () => hasCommand(world, UI_DRAW_CARET));
    expect(hasCommand(world, UI_DRAW_CARET), "a focused graph setting field draws a caret");
    checkFrame(`${GRAPH} typing`, world);
    await typing.stop(world);
    await stepFor(world, SETTLE_STEPS);

    const zoom = project.blueprints.canvas()!.zoom;
    zoom.step(ZOOM_IN_STEPS);
    await stepFor(world, SETTLE_STEPS);
    const fixture = `${GRAPH} zoomed in`;
    const zoomed = checkFrame(fixture, world);
    checkBrokenBuild(fixture, "command shifted by a pixel", zoomed, shifted(zoomed, isShape));
    checkBrokenBuild(fixture, "dropped command", zoomed, dropped(zoomed, isShape));
    checkBrokenBuild(fixture, "swapped pair of commands", zoomed, swapped(zoomed, isShape));
    checkBrokenBuild(fixture, "command drawn without its clip", zoomed, unclipped(zoomed, isShape));
    checkBrokenBuild(fixture, "dropped glyph", zoomed, dropped(zoomed, isGlyph));
    checkBrokenBuild(fixture, "glyph shifted by a pixel", zoomed, shifted(zoomed, isGlyph));
    checkBrokenBuild(fixture, "glyph in the wrong colour", zoomed, recolored(zoomed, isGlyph));
    checkBrokenBuild(fixture, "glyph drawn without its clip", zoomed, unclipped(zoomed, isGlyph));
    checkBrokenBuild(fixture, "dropped image", zoomed, dropped(zoomed, isImage(zoomed)));
    checkBrokenBuild(fixture, "one-pixel image shift", zoomed, shifted(zoomed, isImage(zoomed)));
    checkBrokenBuild(fixture, "wrongly tinted image", zoomed, recolored(zoomed, isImage(zoomed)));
    checkBrokenBuild(fixture, "dropped painter texture", zoomed, dropped(zoomed, isPainted(zoomed)));
    checkBrokenBuild(fixture, "painter texture shifted by a pixel", zoomed, shifted(zoomed, isPainted(zoomed)));
    expect(decoded(zoomed.instances).some(isGrid), `${fixture}: the canvas grid is line instances drawn on the gpu`);
    checkBrokenBuild(fixture, "dropped slanted wire segment", zoomed, droppedHeaviestSlantedWireSegment(zoomed));
    checkBrokenBuild(fixture, "slanted wire shifted by a pixel", zoomed, shiftedHeaviestSlantedWire(zoomed));
    checkBrokenBuild(fixture, "grid drawn after the nodes", zoomed, gridDrawnLast(zoomed));
    checkBrokenBuild(fixture, "wire drawn without its clip", zoomed, unclipped(zoomed, isWire));
    checkBrokenBuild(fixture, "slanted wire drawn without its clip", zoomed, unclipped(zoomed, isSlantedWire));

    await checkZoomSweep(world, zoom);

    project.blueprints.canvas()?.frameAll();
    await stepFor(world, SETTLE_STEPS);
    await openContextMenu(world, PROJECT_PANEL_SPOT);
    const menu = checkFrame(`${GRAPH} with a context menu open`, world);
    expect(coveringFillOver(menu, isImage(menu)) !== NO_INSTANCE, "the context menu covers an image and holds text drawn over it");

    world.resources.insert(new HostGlyphSource(new PixelFontGlyphSource(), new BarGlyphCanvas().create));
    await stepFor(world, SETTLE_STEPS);
    expect(hasCommand(world, UI_DRAW_FONT_TEXT), "with a canvas font the editor draws font text");
    checkFrame(`${GRAPH} with a canvas font and the context menu`, world);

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
