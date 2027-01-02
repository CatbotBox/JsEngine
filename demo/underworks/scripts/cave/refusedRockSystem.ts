import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {refusedTilesIn} from "@jsengine/engine/tileMaps/online";
import {LocalPosition} from "@jsengine/engine/translation";
import {UnderworksConfig} from "../../generated/resources";
import {UNDERWORKS_CONFIG_FILE} from "../session";

const HALF = 0.5;
const REFUSED_PREFAB_FIELD = "UnderworksConfig.dig.refusedPrefab";

export class RefusedRockSystem extends System {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(UnderworksConfig);
    }

    public onUpdate(): void {
        for (const {map: {leftUnits, topUnits, tileSet}, column, row} of refusedTilesIn(this.world)) {
            if (tileSet === undefined) continue;
            const prefab = requirePrefab(this.world.resources.get(UnderworksConfig).dig.refusedPrefab, REFUSED_PREFAB_FIELD, UNDERWORKS_CONFIG_FILE);
            const position = this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), prefab).rootComponent(LocalPosition);
            position.x = leftUnits + (column + HALF) * tileSet.tileWidthUnits;
            position.y = topUnits + (row + HALF) * tileSet.tileHeightUnits;
        }
    }
}
