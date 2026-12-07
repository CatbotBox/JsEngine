import type {Entity} from "../../engine/core";
import type {EditorRequest, EditorResult, EditorUiNode, EditorUiViewInfo} from "../editorProtocol";
import {UI_VIEW_ID} from "../project/dockPanelIds";
import {FakeInspectedWorld} from "./fakeInspectedWorld";
import {uiNodesAt} from "./uiViewNodes";

export const FAKE_UI_SCREEN_WIDTH = 40;
export const FAKE_UI_SCREEN_HEIGHT = 20;

export class FakeUiWorld extends FakeInspectedWorld {
    public nodes: readonly EditorUiNode[] = [];

    public uiViewInfo(): EditorUiViewInfo {
        return {view: UI_VIEW_ID, screenWidth: FAKE_UI_SCREEN_WIDTH, screenHeight: FAKE_UI_SCREEN_HEIGHT, nodes: this.nodes};
    }

    public node(entity: Entity): EditorUiNode {
        const found = this.nodes.find(node => node.entity === entity);
        if (found === undefined) throw new Error(`Entity ${entity} is no UI node in the fake UI world`);
        return found;
    }

    protected override answer(request: EditorRequest): EditorResult {
        switch (request.op) {
            case "getUiViewInfo":
                return this.uiViewInfo();
            case "pickUiNodes":
                return {entities: uiNodesAt(this.nodes, {x: request.x, y: request.y})};
            default:
                return super.answer(request);
        }
    }
}
