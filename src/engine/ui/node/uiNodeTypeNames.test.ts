import {describe, expect, test} from "../../testing/harness";
import {ENGINE_SCHEMAS} from "../../scene/engineComponentSchemas";
import {UiNodeComponent} from "./uiNodeComponent";
import {UI_NODE_TYPE_NAMES} from "./uiNodeTypeNames";
import {UiRect} from "./uiRect";

function uiNodeSchemaNames(): string[] {
    const names: string[] = [];
    for (const entry of ENGINE_SCHEMAS) {
        if (entry.kind !== "componentSchema") continue;
        const schema = entry.build();
        if (schema.ctor === UiRect || schema.ctor.prototype instanceof UiNodeComponent) names.push(schema.name);
    }
    return names;
}

describe("UI node type names", () => {
    test("list exactly UiRect and every engine component that makes an entity a UI node", () => {
        expect([...UI_NODE_TYPE_NAMES].sort()).toEqual(uiNodeSchemaNames().sort());
    });
});
