import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import {Key, NO_MODIFIERS} from "@jsengine/engine/input";
import type {SceneJsonValue} from "@jsengine/engine/scene";
import {MIXED_VALUE_TEXT, UiFocus, UiTextField} from "@jsengine/engine/ui";
import {CollabRole} from "../../project/collabProtocol";
import {schema} from "./inspectorFixtures";
import {InspectorTestWorld} from "./inspectorTestHarness";

const SKY = "Sky";
const GRADIENT: SceneJsonValue = {from: "red", to: "blue"};
const STEPS: SceneJsonValue = {from: "red", to: "blue", steps: 3};
const BROKEN_TEXT = "{\"from\": \"red\",";
const NOT_JSON = "not valid JSON";

describe("a field of a project's own type in the Inspector", () => {
    let inspector: InspectorTestWorld;
    let sky: Entity;

    beforeEach(() => {
        inspector = new InspectorTestWorld(new MemoryPlatform());
        inspector.editorWorld.schemas.push(schema(SKY, [{key: "gradient", kind: "custom", typeName: "Gradient"}]));
    });

    afterEach(() => inspector.dispose());

    async function show(gradients: readonly SceneJsonValue[], role: CollabRole = CollabRole.Editor): Promise<void> {
        const entities = gradients.map((gradient, index) => inspector.editorWorld.addInspected(`sky${index}`, [{typeName: SKY, fields: {gradient}}]));
        sky = entities[0];
        await inspector.open({role});
        await inspector.select(...entities);
    }

    const stored = (): SceneJsonValue | undefined => inspector.editorWorld.fieldOf(sky, SKY, "gradient");
    const area = (): Entity => inspector.widget(SKY, "gradient");
    const shownText = (): string => inspector.component(area(), UiTextField).text;
    const saysNotJson = (): boolean => inspector.shownTexts().some(text => text.includes(NOT_JSON));

    async function leave(): Promise<void> {
        inspector.world.resources.getOrCreate(UiFocus).blur();
        await inspector.settle();
    }

    async function retype(text: string): Promise<void> {
        await inspector.focus(area());
        await inspector.frame({type: "keyDown", key: Key.A, repeat: false, ...NO_MODIFIERS, ctrl: true});
        await inspector.frame({type: "text", text});
        await leave();
    }

    test("is edited as JSON, as one undo step per edit", async () => {
        await show([GRADIENT]);
        expect(JSON.parse(shownText())).toEqual(GRADIENT);
        await retype(JSON.stringify(STEPS));
        expect([stored(), JSON.parse(shownText()), inspector.workspace.undo.undoLabel]).toEqual([STEPS, STEPS, "Edit Sky.gradient"]);
        await inspector.workspace.undoLast();
        await inspector.settle();
        expect([stored(), JSON.parse(shownText())]).toEqual([GRADIENT, GRADIENT]);
    });

    test("text that is not JSON stays in the field with the reason under it until it is corrected or the value changes", async () => {
        await show([GRADIENT]);
        await retype(BROKEN_TEXT);
        expect([stored(), shownText(), saysNotJson()]).toEqual([GRADIENT, BROKEN_TEXT, true]);
        await retype(JSON.stringify(STEPS));
        expect([stored(), saysNotJson()]).toEqual([STEPS, false]);
        await retype(BROKEN_TEXT);
        await inspector.workspace.undoLast();
        await inspector.settle();
        expect([JSON.parse(shownText()), saysNotJson()]).toEqual([GRADIENT, false]);
    });

    test("different values show as mixed and one edit sets them all; a guest only reads", async () => {
        await show([GRADIENT, STEPS]);
        expect([shownText(), inspector.component(area(), UiTextField).placeholder]).toEqual(["", MIXED_VALUE_TEXT]);
        await inspector.focus(area());
        await leave();
        expect(saysNotJson()).toBe(false);
        await retype("[1]");
        expect(inspector.workspace.selection.map(entity => inspector.editorWorld.fieldOf(entity, SKY, "gradient"))).toEqual([[1], [1]]);
        await show([GRADIENT], CollabRole.Guest);
        expect([inspector.shownTexts().includes(JSON.stringify(GRADIENT)), inspector.world.entityManager.hasComponent(area(), UiTextField)]).toEqual([true, false]);
    });
});
