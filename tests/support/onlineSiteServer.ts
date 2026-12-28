import {serveSite} from "../../src/toolchain/serve/devServer";

const FIRST_ARGUMENT = 2;
const PROD = true;
const BUILT_BEFORE = false;
const ISOLATED = true;

const [siteFolder, dataFolderOrNothing] = process.argv.slice(FIRST_ARGUMENT);

void serveSite({
    prod: PROD,
    build: BUILT_BEFORE,
    isolated: ISOLATED,
    siteFolder,
    online: dataFolderOrNothing === undefined ? undefined : {dataFolder: dataFolderOrNothing},
});
