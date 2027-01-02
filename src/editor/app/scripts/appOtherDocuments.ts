import type {DataAssetsPanel} from "../../model/dataAssetsPanel";
import type {OtherDocuments} from "../../model/fileCommands";
import type {EditorAppBlueprints} from "./editorAppBlueprints";
import type {EditorAppCode} from "./editorAppCode";

export function appOtherDocuments(assetsFocused: () => boolean, dataAssetsOrNone: () => DataAssetsPanel | undefined, blueprints: EditorAppBlueprints, code: EditorAppCode, codeBroken: () => boolean): OtherDocuments {
    return {
        focused: () => assetsFocused() || code.focused || blueprints.active !== undefined,
        repairing: () => code.focused && codeBroken(),
        dirty: () => dataAssetsOrNone()?.dirty === true || blueprints.editors()?.anyDirty === true || code.documents?.anyDirty === true,
        save: async () => {
            const document = assetsFocused() ? undefined : code.focused ? code.documents?.active : blueprints.active;
            if (document !== undefined) await document.save();
            else await dataAssetsOrNone()?.save();
        },
        saveAll: async () => {
            const dataAssets = dataAssetsOrNone();
            if (dataAssets?.dirty === true) await dataAssets.save();
            await blueprints.editors()?.saveAll();
            await code.documents?.saveAll();
        },
    };
}
