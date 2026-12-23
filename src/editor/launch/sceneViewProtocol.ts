import type {CellFrame} from "../../backends/cells/cellFrame";
import type {PixelFrame} from "../../backends/pixels/pixelFrame";
import type {BitmapFrame} from "../../hosts/web/bitmapFrame";
import type {EditorFrameInfo} from "../editorProtocol";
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
