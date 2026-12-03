import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {EntityQuery} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {UiFoldout, UiText} from "@jsengine/engine/ui";
import type {StructFieldDescription} from "../../editorProtocol";
import {EDITABLE_INLINE_TEXT} from "./referenceDrawers";
import {EXTRACT_IMAGE_TEXT} from "./inlineAssetDrawer";
import {DOT_IMAGE, FIELD_ASSET_TYPES, FIXTURE_FILES, IMAGE_ASSET_TYPE} from "./inspectorFieldFixtures";
import {schema} from "./inspectorFixtures";
import {InspectorTestWorld} from "./inspectorTestHarness";

const PATTERN_ART = "PatternArt";
const NEW_PALETTE_ENTRY = {char: "#", rgb: "#ffffff"};
const SPRITE_PATTERN: StructFieldDescription = {
    kind: "struct",
    typeName: "SpritePattern",
    fields: [
        {key: "rows", kind: "textLines"},
        {key: "palette", kind: "list", element: {kind: "struct", typeName: "SpritePatternColor", fields: [{key: "char", kind: "string", nullable: false}, {key: "rgb", kind: "string", nullable: false}]},
            elementDefault: NEW_PALETTE_ENTRY},
    ],
};
const INLINE_PATTERN = {rows: [" #", "###", " #"], palette: [{char: "#", rgb: "#ffffff"}]};
const ADD_SUFFIX = "/add";

describe("the Inspector's inline sprite pattern editor", () => {
    let inspector: InspectorTestWorld;
    let art: Entity;

    function widgets(): readonly Entity[] {
        return inspector.binding(PATTERN_ART, "image").drawer.widgets;
    }

    function widgetShowing(text: string): Entity | undefined {
        return widgets().find(widget => inspector.world.entityManager.getComponent<UiText>(widget, UiText)?.text === text);
    }

    function shownFoldoutLabels(): string[] {
        const labels: string[] = [];
        new EntityQuery(inspector.world, [UiFoldout]).stream({read: {foldout: UiFoldout}}).forEach(({foldout}) => labels.push(foldout.label));
        return labels;
    }

    function shownTexts(): string[] {
        const texts: string[] = [];
        new EntityQuery(inspector.world, [UiText]).stream({read: {text: UiText}}).forEach(({text}) => texts.push(text.text));
        return texts;
    }

    beforeEach(async () => {
        inspector = new InspectorTestWorld(new MemoryPlatform());
        inspector.editorWorld.schemas.push(schema(PATTERN_ART, [{key: "image", kind: "asset", assetType: IMAGE_ASSET_TYPE, editableStruct: SPRITE_PATTERN}]));
        inspector.editorWorld.assetTypes.push(...FIELD_ASSET_TYPES);
        for (const [path, text] of FIXTURE_FILES) inspector.files.texts.set(path, text);
        art = inspector.editorWorld.addInspected("art", [{typeName: PATTERN_ART, fields: {image: INLINE_PATTERN}}]);
        await inspector.open();
        await inspector.select(art);
    });

    afterEach(() => inspector.dispose());

    test("an inline pattern shows (inline), the Extract button and a SpritePattern foldout holding its rows and its palette list", () => {
        expect(inspector.component(widgets()[0], UiText).text).toBe(EDITABLE_INLINE_TEXT);
        expect(inspector.world.entityManager.isEnabled(widgetShowing(EXTRACT_IMAGE_TEXT)!)).toBe(true);
        expect(shownFoldoutLabels().includes(SPRITE_PATTERN.typeName!)).toBe(true);
        expect(shownTexts().includes(INLINE_PATTERN.rows.join("\n"))).toBe(true);
    });

    test("adding a palette entry through the inline form writes the whole pattern back as one undo step", async () => {
        const add = widgets().find(widget => inspector.world.entityManager.nameOf(widget)?.endsWith(ADD_SUFFIX) === true)!;
        await inspector.click(add);
        expect(inspector.editorWorld.fieldOf(art, PATTERN_ART, "image")).toEqual({...INLINE_PATTERN, palette: [...INLINE_PATTERN.palette, NEW_PALETTE_ENTRY]});
        expect(inspector.workspace.undo.undoLabel).toBe(`Edit ${PATTERN_ART}.image`);
        await inspector.workspace.undoLast();
        expect(inspector.editorWorld.fieldOf(art, PATTERN_ART, "image")).toEqual(INLINE_PATTERN);
    });

    test("Extract runs the shared extract command on the field", async () => {
        const extracted: string[] = [];
        inspector.workspace.extractInlineImage = (entity, typeName, key) => {
            extracted.push(`${entity} ${typeName}.${key}`);
            return Promise.resolve(undefined);
        };
        await inspector.click(widgetShowing(EXTRACT_IMAGE_TEXT)!);
        expect(extracted).toEqual([`${art} ${PATTERN_ART}.image`]);
    });

    test("a pattern file in the field hides the inline form and Extract", async () => {
        inspector.editorWorld.setFieldOf(art, PATTERN_ART, "image", {path: DOT_IMAGE});
        await inspector.refreshFromWorld();
        expect([inspector.component(widgets()[0], UiText).text, shownFoldoutLabels().includes(SPRITE_PATTERN.typeName!)]).toEqual([DOT_IMAGE, false]);
        expect(inspector.world.entityManager.isEnabled(widgetShowing(EXTRACT_IMAGE_TEXT)!)).toBe(false);
    });
});
