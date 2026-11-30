import {EASE_CURVE_ASSET_TYPE_NAME} from "../../engine/animation/easeCurveAssetType";
import type {SceneJsonValue} from "../../engine/scene";
import type {EditorFieldValue} from "../editorProtocol";
import {CurveFieldView} from "./curveFieldView";
import type {FieldEditorServices} from "./fieldEditorBase";

export interface AssetValueViewHost {
    readonly fieldLabel: string;
    readonly services: FieldEditorServices;

    commit(value: SceneJsonValue, coalesceKey?: string): Promise<unknown>;

    endGesture(coalesceKey: string): void;
}

export interface AssetValueView {
    readonly element: HTMLElement;

    show(values: readonly EditorFieldValue[]): void;
}

export type AssetValueViewFactory = (document: Document, host: AssetValueViewHost) => AssetValueView;

const ASSET_VALUE_VIEWS: ReadonlyMap<string, AssetValueViewFactory> = new Map<string, AssetValueViewFactory>([
    [EASE_CURVE_ASSET_TYPE_NAME, (document, host) => new CurveFieldView(document, host)],
]);

export function assetValueViewFactory(assetType: string): AssetValueViewFactory | undefined {
    return ASSET_VALUE_VIEWS.get(assetType);
}
