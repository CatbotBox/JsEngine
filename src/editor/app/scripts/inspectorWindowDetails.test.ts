import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {EntityQuery, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {insertRenderBackendMarker} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {Children} from "@jsengine/engine/translation";
import {UiButton, UiFoldout, UiLayout, UiPickerState, UiRect, UiText} from "@jsengine/engine/ui";
import {UI_HAIRLINE_EDGES, UiBoxPaint} from "@jsengine/engine/ui/boxPaint";
import type {StructFieldDescription} from "../../editorProtocol";
import {editorAppLookOf} from "./editorAppLook";
import {PICK_ASSET_TEXT} from "./inlineAssetDrawer";
import {FIELD_ASSET_TYPES, FIELD_SCHEMAS, FIXTURE_FILES, IMAGE_ASSET_TYPE, WAYPOINTS} from "./inspectorFieldFixtures";
import {schema} from "./inspectorFixtures";
import {InspectorTestWorld} from "./inspectorTestHarness";
import {EDITABLE_INLINE_TEXT} from "./referenceDrawers";

const PATTERN_ART = "PatternArt";
const SPRITE_PATTERN: StructFieldDescription = {kind: "struct", typeName: "SpritePattern", fields: [{key: "rows", kind: "textLines"}]};
const INLINE_PATTERN = {rows: ["#"]};
const STOPS = [{label: "a", wait: 1}, {label: "b", wait: 2}];
const PLAYER = "Player";

describe("the window look's Inspector details", () => {
    let inspector: InspectorTestWorld;

    async function inspectedIn(backend: RenderBackendKind, prepare: (inspector: InspectorTestWorld) => Entity): Promise<void> {
        inspector = new InspectorTestWorld(new MemoryPlatform());
        insertRenderBackendMarker(inspector.world, backend);
        const entity = prepare(inspector);
        await inspector.open();
        await inspector.select(entity);
    }

    function named(name: string): Entity {
        let found: Entity = NULL_ENTITY;
        new EntityQuery(inspector.world, [UiRect]).stream({}, {includeEntity: true}).forEach(({entity}) => {
            if (inspector.world.entityManager.nameOf(entity) === name) found = entity;
        });
        if (found === NULL_ENTITY) throw new Error(`no widget named ${name}`);
        return found;
    }

    function textOf(entity: Entity): string {
        return inspector.component(entity, UiText).text;
    }

    function foldoutOf(typeName: string): Entity {
        const found = [...inspector.panel.foldoutTypes].find(([, shown]) => shown === typeName);
        if (found === undefined) throw new Error(`no foldout for ${typeName}`);
        return found[0];
    }

    function withWaypoints(world: InspectorTestWorld): Entity {
        world.editorWorld.schemas.push(...FIELD_SCHEMAS);
        return world.editorWorld.addInspected("path", [{typeName: WAYPOINTS, fields: {stops: STOPS, home: null}}]);
    }

    function withInlinePattern(world: InspectorTestWorld): Entity {
        world.editorWorld.schemas.push(schema(PATTERN_ART, [{key: "image", kind: "asset", assetType: IMAGE_ASSET_TYPE, editableStruct: SPRITE_PATTERN}]));
        world.editorWorld.assetTypes.push(...FIELD_ASSET_TYPES);
        for (const [path, text] of FIXTURE_FILES) world.files.texts.set(path, text);
        return world.editorWorld.addInspected("art", [{typeName: PATTERN_ART, fields: {image: INLINE_PATTERN}}]);
    }

    function withInferredPlayer(world: InspectorTestWorld): Entity {
        world.editorWorld.schemas.push(schema(PLAYER, []));
        world.editorWorld.inferredTypes.add(PLAYER);
        return world.editorWorld.addInspected("hero", [{typeName: PLAYER, fields: {}}]);
    }

    afterEach(() => inspector.dispose());

    test("a list shows a muted item count and a + Add button instead of a foldout, and + Add appends an item", async () => {
        await inspectedIn("pixels", withWaypoints);
        const look = editorAppLookOf(inspector.world);
        const count = named("Waypoints.stops/count"), add = named("Waypoints.stops/add");
        expect([textOf(count), inspector.component(count, UiText).foreground, textOf(add), inspector.world.entityManager.hasComponent(add, UiButton)])
            .toEqual(["2 items", look.note, look.listAddTextOrNone, true]);
        expect([...inspector.panel.nestedFoldouts.values()].includes("Waypoints.stops")).toBe(false);
        expect(inspector.component(named("inspector.Waypoints.stops"), UiLayout).direction).toBe("row");
        await inspector.click(add);
        expect(inspector.editorWorld.fieldOf(inspector.panel.entities[0], WAYPOINTS, "stops")).toEqual([...STOPS, {label: "", wait: 0}]);
    });

    test("the cells look keeps the list foldout with its + button", async () => {
        await inspectedIn("cells", withWaypoints);
        expect([...inspector.panel.nestedFoldouts.values()].includes("Waypoints.stops")).toBe(true);
        expect(textOf(named("Waypoints.stops/add"))).toBe("+");
    });

    test("an inline value shows (inline) as muted plain text with a … button that opens the file picker", async () => {
        await inspectedIn("pixels", withInlinePattern);
        const look = editorAppLookOf(inspector.world);
        const shown = inspector.binding(PATTERN_ART, "image").drawer.widgets[0];
        expect([textOf(shown), inspector.component(shown, UiText).foreground, inspector.world.entityManager.hasComponent(shown, UiButton)]).toEqual([EDITABLE_INLINE_TEXT, look.note, true]);
        expect([inspector.component(shown, UiBoxPaint).hairlineEdges, inspector.component(shown, UiButton).background]).toEqual([UI_HAIRLINE_EDGES.none, look.roles.panel]);
        const pick = inspector.binding(PATTERN_ART, "image").drawer.widgets.find(widget => inspector.world.entityManager.getComponent<UiText>(widget, UiText)?.text === PICK_ASSET_TEXT)!;
        await inspector.click(pick);
        expect(inspector.component(shown, UiPickerState).popup).not.toBe(NULL_ENTITY);
    });

    test("an inferred component carries a warning-coloured badge after its name; the cells look keeps the (inferred) label", async () => {
        await inspectedIn("pixels", withInferredPlayer);
        const look = editorAppLookOf(inspector.world);
        const foldout = inspector.component(foldoutOf(PLAYER), UiFoldout);
        const badge = inspector.component(foldout.trailing, Children).children.find(child => inspector.world.entityManager.getComponent<UiText>(child, UiText)?.text === look.inferredBadgeOrNone);
        expect([foldout.label, badge === undefined ? undefined : inspector.component(badge, UiText).foreground]).toEqual([PLAYER, look.warning]);
        inspector.dispose();
        await inspectedIn("cells", withInferredPlayer);
        expect(inspector.component(foldoutOf(PLAYER), UiFoldout).label).toBe(`${PLAYER} (inferred)`);
    });
});
