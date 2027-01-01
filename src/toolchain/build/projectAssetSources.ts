import {DISK_FILE_SYSTEM} from "../files/diskFileSystem";
import type {ToolchainFileSystem} from "../files/toolchainFileSystem";
import {hasProjectManifest, readProjectManifest} from "../project";
import {documentPathsUnder, isProjectDocument} from "../projectDocuments";
import {isFontFile} from "./projectAssetRecorder";
import type {ProjectAssetSources} from "./projectAssetRecorder";

export function projectAssetSourcesOf(folder: string, fileSystem: ToolchainFileSystem = DISK_FILE_SYSTEM): ProjectAssetSources {
    return {
        documents: documentPathsUnder(folder, isProjectDocument, fileSystem),
        fontFiles: documentPathsUnder(folder, isFontFile, fileSystem),
        splashImageOrNone: hasProjectManifest(folder, fileSystem) ? readProjectManifest(folder, fileSystem).splash?.image : undefined,
    };
}
