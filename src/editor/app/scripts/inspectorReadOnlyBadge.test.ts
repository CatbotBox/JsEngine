import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {insertRenderBackendMarker, TextColor} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {Children} from "@jsengine/engine/translation";
import {UiFoldout, UiInteractable, UiText} from "@jsengine/engine/ui";
import type {EditorComponentDescription} from "../../editorProtocol";
import {editorAppLookOf} from "./editorAppLook";
import {InspectorTestWorld} from "./inspectorTestHarness";

const DERIVED = "LocalToWorld";
const DERIVED_SCHEMA: EditorComponentDescription = {typeName: DERIVED, persistence: "implied", fields: [{key: "matrix", kind: "number"}], inferred: false, category: "Transform"};

describe("a read-only component's header", () => {
    let inspector: InspectorTestWorld;

    async function inspectedIn(backend: RenderBackendKind): Promise<Entity> {
        inspector = new InspectorTestWorld(new MemoryPlatform());
        insertRenderBackendMarker(inspector.world, backend);
        inspector.editorWorld.schemas.push(DERIVED_SCHEMA);
        const entity = inspector.editorWorld.addInspected("moved", [{typeName: DERIVED, fields: {matrix: 1}}]);
        await inspector.open();
        await inspector.select(entity);
        const [foldout] = inspector.panel.foldoutTypes.keys();
        return foldout;
    }

    afterEach(() => inspector.dispose());

    test("the window look mutes a read-only component's name, as the DOM does; the cells look leaves it to the theme", async () => {
        const windowFoldout = await inspectedIn("pixels");
        expect(inspector.component(windowFoldout, UiFoldout).titleForeground).toBe(editorAppLookOf(inspector.world).note);
        inspector.dispose();
        const cellsFoldout = await inspectedIn("cells");
        expect(inspector.component(cellsFoldout, UiFoldout).titleForeground).toBe(TextColor.DEFAULT);
    });

    test("the window look shows read-only as a muted badge on the right with a disabled menu, as the DOM does", async () => {
        const foldout = await inspectedIn("pixels");
        const widget = inspector.component(foldout, UiFoldout);
        const [badge, menu] = inspector.component(widget.trailing, Children).children;
        const look = editorAppLookOf(inspector.world);
        expect([widget.label, inspector.component(badge, UiText).text, inspector.component(badge, UiText).foreground]).toEqual([DERIVED, look.readOnlyBadgeOrNone, look.note]);
        expect([inspector.component(menu, UiText).text, inspector.component(menu, UiInteractable).disabled, inspector.panel.menuButtons.has(menu)]).toEqual([look.glyphs.componentMenu, true, false]);
    });

    test("the cells look keeps read-only in the header's label", async () => {
        const foldout = await inspectedIn("cells");
        const widget = inspector.component(foldout, UiFoldout);
        expect([widget.label, widget.trailing]).toEqual([`${DERIVED} (read-only)`, NULL_ENTITY]);
    });
});
