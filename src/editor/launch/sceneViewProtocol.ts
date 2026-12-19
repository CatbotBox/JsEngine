import {isCellFrame} from "../../backends/cells/cellFrame";
import type {CellFrame} from "../../backends/cells/cellFrame";
import {isPixelFrame} from "../../backends/pixels/pixelFrame";
import type {PixelFrame} from "../../backends/pixels/pixelFrame";
import {isBitmapFrame} from "../../hosts/web/bitmapFrame";
import type {BitmapFrame} from "../../hosts/web/bitmapFrame";
import type {EditorFrameInfo} from "../editorProtocol";
import {sceneViewWorkerFieldsOf} from "../model/sceneViewMessages";
import type {SCENE_VIEW_MESSAGE_TYPE} from "../model/sceneViewMessages";
import type {FramedViewId} from "../project/dockPanelIds";

export {isSceneViewPageMessage, SCENE_VIEW_MESSAGE_TYPE} from "../model/sceneViewMessages";
export type {SceneViewCloseMessage, SceneViewOpenMessage, SceneViewPageMessage, SceneViewPresentedMessage, SceneViewResizeMessage} from "../model/sceneViewMessages";

interface SceneViewMessage {
    readonly type: typeof SCENE_VIEW_MESSAGE_TYPE;
    readonly view: FramedViewId;
}

export interface SceneViewCellFrameMessage extends SceneViewMessage {
    readonly kind: "frame";
    readonly frame: CellFrame;
    readonly info?: EditorFrameInfo;
}

export interface SceneViewPixelFrameMessage extends SceneViewMessage {
    readonly kind: "pixelFrame";
    readonly frame: PixelFrame;
    readonly info?: EditorFrameInfo;
}

export interface SceneViewBitmapFrameMessage extends SceneViewMessage {
    readonly kind: "bitmapFrame";
    readonly frame: BitmapFrame;
    readonly info?: EditorFrameInfo;
}

export interface SceneViewRepeatedFrameMessage extends SceneViewMessage {
    readonly kind: "repeatedFrame";
    readonly info: EditorFrameInfo;
}

export interface SceneViewErrorMessage extends SceneViewMessage {
    readonly kind: "error";
    readonly message: string;
}

export type SceneViewWorkerMessage = SceneViewCellFrameMessage | SceneViewPixelFrameMessage | SceneViewBitmapFrameMessage | SceneViewRepeatedFrameMessage | SceneViewErrorMessage;

export function isSceneViewWorkerMessage(value: unknown): value is SceneViewWorkerMessage {
    const fields = sceneViewWorkerFieldsOf(value);
    switch (fields?.kind) {
        case "frame":
            return isCellFrame(fields.frame);
        case "pixelFrame":
            return isPixelFrame(fields.frame);
        case "bitmapFrame":
            return isBitmapFrame(fields.frame);
        case "repeatedFrame":
        case "error":
            return true;
        default:
            return false;
    }
}
