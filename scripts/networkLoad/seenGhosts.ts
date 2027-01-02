import {GhostOwner} from "../../src/engine/network";
import type {ReplicatedComponentLayout, ReplicationLayout, SnapshotReader} from "../../src/engine/network";
import {ComponentType} from "../../src/engine/core";

interface SeenGhost {
    readonly carried: Uint8Array;
    readonly values: Float64Array;
}

const CARRIED = 1;
const NO_OWN_GHOST = undefined;
const CONNECTION_ID_FIELD = 0;

export class SeenGhosts {
    private readonly ghosts = new Map<number, SeenGhost>();
    private readonly owner: ReplicatedComponentLayout;
    private _ownGhostId: number | undefined = NO_OWN_GHOST;

    public constructor(private readonly layout: ReplicationLayout) {
        this.owner = layout.componentOf(ComponentType.of(GhostOwner))!;
    }

    public get count(): number {
        return this.ghosts.size;
    }

    public get ownGhostId(): number | undefined {
        return this._ownGhostId;
    }

    public read(reader: SnapshotReader, connectionId: number): void {
        for (let left = reader.prefabDefinitionCount(); left > 0; left--) reader.readPrefabDefinition();
        for (let left = reader.despawnedGhostCount(); left > 0; left--) this.ghosts.delete(reader.readDespawnedGhost());
        for (let left = reader.spawnedGhostCount(); left > 0; left--) {
            reader.readSpawnedGhost();
            this.ghosts.set(reader.ghostId, this.unseenGhost());
        }
        for (let left = reader.fullStateCount(); left > 0; left--) this.readFullState(reader, connectionId);
        for (let left = reader.deltaCount(); left > 0; left--) {
            const {carried, values} = this.ghosts.get(reader.readDeltaGhostId())!;
            reader.readGhostDelta(this.layout, carried, values);
        }
        reader.finish();
    }

    private readFullState(reader: SnapshotReader, connectionId: number): void {
        const components = reader.readFullState(), ghostId = reader.ghostId, {carried, values} = this.ghosts.get(ghostId)!, {owner} = this;
        for (let left = components; left > 0; left--) {
            const component = reader.readComponentLayout(this.layout);
            reader.readComponentWire(component, values);
            carried[component.index] = CARRIED;
        }
        if (carried[owner.index] === CARRIED && values[owner.slotOffset + owner.fields[CONNECTION_ID_FIELD].slotOffset] === connectionId) this._ownGhostId = ghostId;
    }

    private unseenGhost(): SeenGhost {
        return {carried: new Uint8Array(this.layout.components.length), values: new Float64Array(this.layout.slotCount)};
    }
}
