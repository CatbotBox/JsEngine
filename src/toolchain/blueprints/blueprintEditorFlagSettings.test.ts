import {describe, expect, test} from "../../engine/testing/harness";
import {BLUEPRINT_FLAG_SETTINGS} from "../../editor/model/blueprints/blueprintNodeListSettings";
import type {BlueprintFlagSetting} from "../../editor/model/blueprints/blueprintNodeListSettings";
import {BLUEPRINT_NODES} from "./blueprintNodes";
import {settingKindsOf} from "./blueprintSettingKinds";

function byTypeAndSetting(flags: readonly BlueprintFlagSetting[]): readonly BlueprintFlagSetting[] {
    return [...flags].sort((a, b) => a.type.localeCompare(b.type) || a.setting.localeCompare(b.setting));
}

describe("blueprint flag settings the editor edits", () => {
    test("the editor's table of on or off node settings matches the node definitions' flag settings", () => {
        const defined = [...BLUEPRINT_NODES].flatMap(([type, definition]) => [...settingKindsOf(definition)].filter(([, kind]) => kind === "flag").map(([setting]) => ({type, setting})));
        expect([defined.length > 0, byTypeAndSetting(BLUEPRINT_FLAG_SETTINGS)]).toEqual([true, byTypeAndSetting(defined)]);
    });
});
