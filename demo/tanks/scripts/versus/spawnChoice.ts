import type {TankSpawnPoint} from "../../generated/resources";

export const NO_SPAWN_POINT = -1;

export class EnemyPositions {
    public readonly xs: number[] = [];
    public readonly ys: number[] = [];
    public readonly teams: number[] = [];

    public clear(): void {
        this.xs.length = this.ys.length = this.teams.length = 0;
    }

    public add(x: number, y: number, team: number): void {
        this.xs.push(x);
        this.ys.push(y);
        this.teams.push(team);
    }
}

function nearestEnemyDistanceSquared(point: TankSpawnPoint, enemies: EnemyPositions, ownTeam: number): number {
    let nearest = Number.POSITIVE_INFINITY;
    for (let i = 0; i < enemies.xs.length; i++) {
        if (enemies.teams[i] === ownTeam) continue;
        const dx = point.xUnits - enemies.xs[i], dy = point.yUnits - enemies.ys[i];
        nearest = Math.min(nearest, dx * dx + dy * dy);
    }
    return nearest;
}

export function farthestSpawnPointIndex(points: readonly TankSpawnPoint[], enemies: EnemyPositions, ownTeam: number): number {
    let farthest = NO_SPAWN_POINT, farthestDistanceSquared = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < points.length; i++) {
        const distanceSquared = nearestEnemyDistanceSquared(points[i], enemies, ownTeam);
        if (distanceSquared === Number.POSITIVE_INFINITY) return NO_SPAWN_POINT;
        if (distanceSquared <= farthestDistanceSquared) continue;
        farthest = i;
        farthestDistanceSquared = distanceSquared;
    }
    return farthest;
}
