import {dataAssetDocumentText, sceneDocumentText} from "../../engine/scene";
import type {SceneDocument} from "../../engine/scene";
import type {TypedDataAssetDocument} from "../../engine/scene/dataAssetSchemaDocument";
import {withLineBreaksOf} from "../documentLineBreaks";

export function sceneFileText(originalText: string, document: SceneDocument): string {
    return withLineBreaksOf(originalText, sceneDocumentText(document));
}

export function dataAssetFileText(originalText: string, document: TypedDataAssetDocument): string {
    return withLineBreaksOf(originalText, dataAssetDocumentText(document));
}
