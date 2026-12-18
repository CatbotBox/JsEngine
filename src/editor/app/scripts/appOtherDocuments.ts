import type {DataAssetsPanel} from "../../model/dataAssetsPanel";
import type {OtherDocuments} from "../../model/fileCommands";
import type {EditorAppBlueprints} from "./editorAppBlueprints";

export function appOtherDocuments(assetsFocused: () => boolean, dataAssetsOrNone: () => DataAssetsPanel | undefined, blueprints: EditorAppBlueprints): OtherDocuments {
    return {
        focused: () => assetsFocused() || blueprints.active !== undefined,
        dirty: () => dataAssetsOrNone()?.dirty === true || blueprints.editors()?.anyDirty === true,
        save: async () => {
            const blueprint = assetsFocused() ? undefined : blueprints.active;
            if (blueprint !== undefined) await blueprint.save();
            else await dataAssetsOrNone()?.save();
        },
        saveAll: async () => {
            const dataAssets = dataAssetsOrNone();
            if (dataAssets?.dirty === true) await dataAssets.save();
            await blueprints.editors()?.saveAll();
        },
    };
}
