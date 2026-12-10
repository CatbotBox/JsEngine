import {Resource} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";

export class ShellContacts extends Resource {
    public readonly targets: Entity[] = [];
    public readonly pushXs: number[] = [];
    public readonly pushYs: number[] = [];
    public readonly shooterTeams: number[] = [];

    public get count(): number {
        return this.targets.length;
    }

    public record(target: Entity, pushX: number, pushY: number, shooterTeam: number): void {
        this.targets.push(target);
        this.pushXs.push(pushX);
        this.pushYs.push(pushY);
        this.shooterTeams.push(shooterTeam);
    }

    public clear(): void {
        this.targets.length = this.pushXs.length = this.pushYs.length = this.shooterTeams.length = 0;
    }
}
