import {writeBlueprintFixtures} from "../src/toolchain/blueprints/blueprintFixtures";

for (const path of writeBlueprintFixtures()) console.log(`wrote ${path}`);
