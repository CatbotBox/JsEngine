import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems} from "@jsengine/engine/core";
import {insertRenderBackendMarker} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {UiRect} from "@jsengine/engine/ui";
import {EditorAppLookSystem} from "./editorAppLookSystem";
import {WINDOW_SPACING} from "./editorCssSpacing";
import {addSampleEntity, INSPECTED_SCHEMAS} from "./inspectorFixtures";
import {InspectorTestWorld} from "./inspectorTestHarness";
import {EditorAppLookDetailsSystem} from "./lookDetailsSystem";
import {EditorAppLookSpacingSystem} from "./lookSpacingSystem";

const HALF = 0.5;
const CENTRING_TOLERANCE_UNITS = 0.01;

interface Placement {
    readonly centreOffset: number;
    readonly width: number;
    readonly gapBelowComponents: number;
}

describe("the Inspector's Add Component button", () => {
    let inspector: InspectorTestWorld;

    async function placementIn(backend: RenderBackendKind): Promise<Placement> {
        inspector = new InspectorTestWorld(new MemoryPlatform());
        insertRenderBackendMarker(inspector.world, backend);
        createSystems(inspector.world, [EditorAppLookSystem, EditorAppLookDetailsSystem, EditorAppLookSpacingSystem]);
        inspector.editorWorld.schemas.push(...INSPECTED_SCHEMAS);
        const sample = addSampleEntity(inspector.editorWorld, "sample", 1, HALF);
        await inspector.open();
        await inspector.select(sample);
        const button = inspector.component(inspector.entity("inspectorAddComponent"), UiRect), row = inspector.component(inspector.entity("inspectorAddComponentRow"), UiRect);
        const components = inspector.component(inspector.entity("inspectorComponents"), UiRect);
        return {centreOffset: button.x + button.width * HALF - (row.x + row.width * HALF), width: button.width, gapBelowComponents: button.y - (components.y + components.height)};
    }

    afterEach(() => inspector.dispose());

    test("the window look centres it under the components, at the DOM's minimum width and top margin", async () => {
        const placement = await placementIn("pixels");
        expect(Math.abs(placement.centreOffset)).toBeLessThan(CENTRING_TOLERANCE_UNITS);
        expect(placement.width >= WINDOW_SPACING.addComponentButtonMinWidth).toBe(true);
        expect(placement.gapBelowComponents).toBeCloseTo(WINDOW_SPACING.addComponentMarginTop);
    });

    test("the cells look keeps it at the start of the panel's last row", async () => {
        const placement = await placementIn("cells");
        expect(placement.centreOffset).toBeLessThan(0);
    });
});
