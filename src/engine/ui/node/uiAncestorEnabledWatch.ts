import type {Entity, World} from "../../core";

export class UiAncestorEnabledWatch {
    private readonly _enabledAtLayout = new Map<Entity, boolean>();

    public clear(): void {
        this._enabledAtLayout.clear();
    }

    public record(world: World, ancestor: Entity): boolean {
        const enabled = world.entityManager.isEnabled(ancestor);
        this._enabledAtLayout.set(ancestor, enabled);
        return enabled;
    }

    public changed(world: World): boolean {
        const entityManager = world.entityManager;
        for (const [ancestor, enabled] of this._enabledAtLayout) {
            if (!entityManager.exists(ancestor) || entityManager.isEnabled(ancestor) !== enabled) return true;
        }
        return false;
    }
}
