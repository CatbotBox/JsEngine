import {reportWgslModuleChanges, writeWgslModules} from "../src/toolchain/generate/wgslModules";

const changes = writeWgslModules();
reportWgslModuleChanges(changes);
console.log(`${changes.moduleCount} WGSL modules up to date`);
