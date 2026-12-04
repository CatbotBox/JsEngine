import {isCellFrame} from "../../backends/cells/cellFrame";
import type {CellFrame} from "../../backends/cells/cellFrame";
import {isPixelFrame} from "../../backends/pixels/pixelFrame";
import type {PixelFrame} from "../../backends/pixels/pixelFrame";
import {isBitmapFrame} from "../../hosts/web/bitmapFrame";
import type {BitmapFrame} from "../../hosts/web/bitmapFrame";
import type {EditorViewInfo} from "../editorProtocol";
import {sceneViewWorkerFieldsOf} from "../model/sceneViewMessages";
import type {SCENE_VIEW_MESSAGE_TYPE} from "../model/sceneViewMessages";
import type {SceneViewId} from "../project/dockPanelIds";

export {isSceneViewPageMessage, SCENE_VIEW_MESSAGE_TYPE} from "../model/sceneViewMessages";
export type {SceneViewCloseMessage, SceneViewOpenMessage, SceneViewPageMessage, SceneViewPresentedMessage, SceneViewResizeMessage} from "../model/sceneViewMessages";

interface SceneViewMessage {
    readonly type: typeof SCENE_VIEW_MESSAGE_TYPE;
    readonly view: SceneViewId;
}

export interface SceneViewCellFrameMessage extends SceneViewMessage {
    readonly kind: "frame";
    readonly frame: CellFrame;
    readonly info?: EditorViewInfo;
}

export interface SceneViewPixelFrameMessage extends SceneViewMessage {
    readonly kind: "pixelFrame";
    readonly frame: PixelFrame;
    readonly info?: EditorViewInfo;
}

export interface SceneViewBitmapFrameMessage extends SceneViewMessage {
    readonly kind: "bitmapFrame";
    readonly frame: BitmapFrame;
    readonly info?: EditorViewInfo;
}

export interface SceneViewErrorMessage extends SceneViewMessage {
    readonly kind: "error";
    readonly message: string;
}

export type SceneViewWorkerMessage = SceneViewCellFrameMessage | SceneViewPixelFrameMessage | SceneViewBitmapFrameMessage | SceneViewErrorMessage;

export function isSceneViewWorkerMessage(value: unknown): value is SceneViewWorkerMessage {
    const fields = sceneViewWorkerFieldsOf(value);
    switch (fields?.kind) {
        case "frame":
            return isCellFrame(fields.frame);
        case "pixelFrame":
            return isPixelFrame(fields.frame);
        case "bitmapFrame":
            return isBitmapFrame(fields.frame);
        case "error":
            return true;
        default:
            return false;
    }
}
