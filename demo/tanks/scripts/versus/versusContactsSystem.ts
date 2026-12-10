import {NetworkRoles, Resource, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {NetworkServer} from "@jsengine/engine/network";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {Tank} from "../components";
import {isServerHost, isVersus} from "../session";
import {ShellContacts} from "../shellContacts";
import {ShellHitSystem} from "../shellHitSystem";
import {VersusPhase} from "./versusComponents";
import {versusPhaseOf} from "./versusState";

export class VersusTankHits extends Resource {
    public readonly targets: Entity[] = [];
    public readonly shooterTeams: number[] = [];

    public get count(): number {
        return this.targets.length;
    }

    public clear(): void {
        this.targets.length = this.shooterTeams.length = 0;
    }
}

export class VersusContactsSystem extends System {
    private _hits!: VersusTankHits;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [ShellHitSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
        this.requireResourceForUpdate(ShellContacts);
        this._hits = this.world.resources.getOrCreate(VersusTankHits);
    }

    onUpdate(): void {
        if (!isServerHost(this.world) || !isVersus(this.world) || versusPhaseOf(this.world) !== VersusPhase.Round) return;
        const contacts = this.world.resources.get(ShellContacts), entities = this.world.entityManager;
        for (let contact = 0; contact < contacts.count; contact++) {
            const target = contacts.targets[contact];
            if (entities.getComponent<Tank>(target, Tank) === undefined) continue;
            this._hits.targets.push(target);
            this._hits.shooterTeams.push(contacts.shooterTeams[contact]);
        }
    }
}
