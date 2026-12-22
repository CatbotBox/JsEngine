import {World} from "../world";
import {emberCitadel} from "./emberCitadel";
import {engineRoom} from "./engineRoom";
import {skyGarden} from "./skyGarden";
import {toyWorkshop} from "./toyWorkshop";

export const WORLD_BUILDERS: readonly (() => World)[] = [toyWorkshop, engineRoom, skyGarden, emberCitadel];
