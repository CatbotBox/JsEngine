import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import {insertRenderBackendMarker} from "@jsengine/engine/rendering";
import {Children} from "@jsengine/engine/translation";
import {UiOffset, UiPicker, UiText, UiTextField, UiTooltip} from "@jsengine/engine/ui";
import {UiLines} from "@jsengine/engine/ui/lines";
import {assetDragPayload} from "../../model/projectDrops";
import {NO_REFERENCE_LABEL} from "../../model/referenceChoices";
import {CHEVRON_COLUMNS} from "./chevron";
import {CLIP_PICK_TEXT} from "./clipDrawer";
import {editorAppLookOf} from "./editorAppLook";
import {pickEntityTooltip} from "./entityPickDrawer";
import {ART, ANIMATION_ASSET_TYPE, DOT_IMAGE, FIELD_ASSET_TYPES, FIELD_SCHEMAS, FIXTURE_FILES, IMAGE_ASSET_TYPE, RING_IMAGE, WAVE_ANIMATION, WAVE_CLIPS} from "./inspectorFieldFixtures";
import {INSPECTED_SCHEMAS, LINK} from "./inspectorFixtures";
import {InspectorTestWorld} from "./inspectorTestHarness";

const PICKER_WIDGET = 1;
const PICK_BUTTON_WIDGET = 1;
const NO_COLUMNS = 0;
const CHEVRON_STROKES = 2;
const TRAILING_EDGE = 1;

describe("the editor app's Inspector entity, asset and animation clip pickers", () => {
    let inspector: InspectorTestWorld;
    let target: Entity, linked: Entity, art: Entity;

    function labelOf(typeName: string, key: string, index?: number): string {
        return inspector.component(inspector.widget(typeName, key, index), UiText).text;
    }

    function pickerLabels(typeName: string, key: string, index?: number): string[] {
        return inspector.component(inspector.widget(typeName, key, index), UiPicker).items.map(item => item.detail === "" ? item.label : `${item.label} ${item.detail}`);
    }

    beforeEach(async () => {
        inspector = new InspectorTestWorld(new MemoryPlatform());
        inspector.editorWorld.schemas.push(...INSPECTED_SCHEMAS, ...FIELD_SCHEMAS);
        inspector.editorWorld.assetTypes.push(...FIELD_ASSET_TYPES);
        for (const [path, text] of FIXTURE_FILES) inspector.files.texts.set(path, text);
        target = inspector.editorWorld.addInspected("target", []);
        linked = inspector.editorWorld.addInspected("linked", [{typeName: LINK, fields: {target: null, points: []}}]);
        art = inspector.editorWorld.addInspected("art", [{typeName: ART, fields: {image: {path: RING_IMAGE}, animation: {path: WAVE_ANIMATION}, clip: "idle"}}]);
        await inspector.open();
    });

    afterEach(() => inspector.dispose());

    test("an entity field shows its entity's name and its picker offers (none) and the scene's entities; choosing one is one undo step", async () => {
        await inspector.select(linked);
        expect(labelOf(LINK, "target")).toBe(NO_REFERENCE_LABEL);
        await inspector.pickFrom(inspector.widget(LINK, "target"), "targ");
        expect(pickerLabels(LINK, "target")).toEqual([NO_REFERENCE_LABEL, `target #${target}`, `linked #${linked}`, `art #${art}`]);
        expect([inspector.editorWorld.fieldOf(linked, LINK, "target"), labelOf(LINK, "target"), inspector.workspace.undo.undoLabel]).toEqual([target, "target", "Edit Link.target"]);
        await inspector.workspace.undoLast();
        expect(inspector.editorWorld.fieldOf(linked, LINK, "target")).toBe(null);
    });

    test("the pick button beside an entity field arms a Scene view pick, and the picked entity is written as one undo step; a cancelled pick writes nothing", async () => {
        await inspector.select(linked);
        const pick = inspector.widget(LINK, "target", PICK_BUTTON_WIDGET);
        expect([inspector.component(pick, UiText).text, inspector.component(pick, UiTooltip).text]).toEqual([editorAppLookOf(inspector.world).glyphs.pickEntity, pickEntityTooltip("target")]);
        await inspector.click(pick);
        expect(inspector.workspace.pickingEntity).toBe(true);
        inspector.workspace.cancelEntityPick();
        await inspector.settle();
        expect(inspector.editorWorld.fieldOf(linked, LINK, "target")).toBe(null);
        await inspector.click(pick);
        inspector.workspace.finishEntityPick(art);
        await inspector.settle();
        await inspector.settle();
        expect([inspector.workspace.pickingEntity, inspector.editorWorld.fieldOf(linked, LINK, "target"), inspector.workspace.undo.undoLabel]).toEqual([false, art, `Edit ${LINK}.target`]);
    });

    test("the cells look's entity picker has no chevron; the window look's ends in the DOM select's chevron with room kept for it", async () => {
        await inspector.select(linked);
        const cellsPicker = inspector.widget(LINK, "target");
        expect([inspector.world.entityManager.hasComponent(cellsPicker, Children), inspector.component(cellsPicker, UiText).trailingColumns]).toEqual([false, NO_COLUMNS]);
        inspector.dispose();
        inspector = new InspectorTestWorld(new MemoryPlatform());
        insertRenderBackendMarker(inspector.world, "pixels");
        inspector.editorWorld.schemas.push(...INSPECTED_SCHEMAS, ...FIELD_SCHEMAS);
        const linkedAgain = inspector.editorWorld.addInspected("linked", [{typeName: LINK, fields: {target: null, points: []}}]);
        await inspector.open();
        await inspector.select(linkedAgain);
        const picker = inspector.widget(LINK, "target");
        const [shown] = inspector.component(picker, Children).children;
        const lines = inspector.component(shown, UiLines);
        expect([lines.count, lines.colors[0], inspector.component(shown, UiOffset).anchorX]).toEqual([CHEVRON_STROKES, editorAppLookOf(inspector.world).chevronColorOrNone, TRAILING_EDGE]);
        expect(inspector.component(picker, UiText).trailingColumns).toBe(CHEVRON_COLUMNS);
    });

    test("an entity dragged from the Hierarchy onto an entity field is written, but several dragged entities are not", async () => {
        await inspector.select(linked);
        const binding = inspector.binding(LINK, "target");
        await binding.dropped(inspector.widget(LINK, "target"), {kind: "entities", entities: [target, art]});
        expect(inspector.editorWorld.fieldOf(linked, LINK, "target")).toBe(null);
        await binding.dropped(inspector.widget(LINK, "target"), {kind: "entities", entities: [art]});
        expect(inspector.editorWorld.fieldOf(linked, LINK, "target")).toBe(art);
    });

    test("an asset field lists only the project files of its asset type after (none) and writes the chosen path", async () => {
        await inspector.select(art);
        expect(labelOf(ART, "image")).toBe(RING_IMAGE);
        await inspector.pickFrom(inspector.widget(ART, "image"), "dot");
        expect(pickerLabels(ART, "image")).toEqual([NO_REFERENCE_LABEL, DOT_IMAGE, RING_IMAGE]);
        expect(inspector.editorWorld.fieldOf(art, ART, "image")).toEqual({path: DOT_IMAGE});
        await inspector.pickFrom(inspector.widget(ART, "image"), "none");
        expect([inspector.editorWorld.fieldOf(art, ART, "image"), labelOf(ART, "image")]).toEqual([null, NO_REFERENCE_LABEL]);
        expect([IMAGE_ASSET_TYPE, ANIMATION_ASSET_TYPE].map(type => inspector.workspace.assetTypes.has(type))).toEqual([true, true]);
    });

    test("a file of the field's asset type dragged from the Project panel is written; a file of another type is not accepted", async () => {
        await inspector.select(art);
        const binding = inspector.binding(ART, "image");
        const field = inspector.widget(ART, "image");
        const dot = assetDragPayload([], DOT_IMAGE, "image");
        const animation = assetDragPayload([], WAVE_ANIMATION, "spriteAnimation");
        expect([binding.acceptsDrop(field, dot), binding.acceptsDrop(field, animation), binding.acceptsDrop(field, {kind: "entities", entities: [target]})]).toEqual([true, false, false]);
        await binding.dropped(field, dot);
        expect([inspector.editorWorld.fieldOf(art, ART, "image"), inspector.workspace.undo.undoLabel]).toEqual([{path: DOT_IMAGE}, `Edit ${ART}.image`]);
    });

    test("an animation clip field keeps its text field and picks among the clips of the shared animation file", async () => {
        await inspector.select(art);
        expect([inspector.component(inspector.widget(ART, "clip"), UiTextField).text, labelOf(ART, "clip", PICKER_WIDGET)]).toEqual(["idle", CLIP_PICK_TEXT]);
        await inspector.pickFrom(inspector.widget(ART, "clip", PICKER_WIDGET), "wave");
        expect(pickerLabels(ART, "clip", PICKER_WIDGET)).toEqual(["First clip", ...WAVE_CLIPS]);
        expect(inspector.editorWorld.fieldOf(art, ART, "clip")).toBe("wave");
        expect(inspector.component(inspector.widget(ART, "clip"), UiTextField).text).toBe("wave");
    });
});
