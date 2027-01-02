import {BeforeTranslationSystemGroup, NetworkRoles, Resource, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {openSavedWorld, SavedWorld} from "@jsengine/engine/savedWorlds";
import {SavedTileMap} from "@jsengine/engine/tileMaps/saving";
import {CaveTiles} from "../cave/caveTiles";
import {isServing, playsAlone} from "../session";
import {UNDERWORKS_WORLD} from "./savedDiggers";

const CAVE_NAME = "cave";

export class SavedCave extends Resource {
    public constructor(public readonly tiles: SavedTileMap) {
        super();
    }
}

export class CaveSavingSystem extends System {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected override onCreate(): void {
        openSavedWorld(this.world, UNDERWORKS_WORLD);
        this.requireResourceForUpdate(SavedWorld);
    }

    public onUpdate(): void {
        const {resources} = this.world, saved = resources.tryGet(SavedCave);
        if (!isServing(this.world) && !playsAlone(this.world)) return;
        if (saved !== undefined) {
            saved.tiles.saveChanges();
            return;
        }
        const tiles = resources.getOrCreate(CaveTiles);
        if (tiles.find(this.world) && !tiles.isEmpty) resources.insert(new SavedCave(new SavedTileMap(resources.get(SavedWorld), tiles.shown, CAVE_NAME)));
    }
}
