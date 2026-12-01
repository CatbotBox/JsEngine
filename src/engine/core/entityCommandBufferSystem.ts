import {System} from "./system";
import {EntityCommandBuffer} from "./entityCommandBuffer";
import {RootSystemGroup} from "./rootSystemGroup";
import {SimulationSystemGroup} from "./simulationSystemGroup";
import type {SystemCtor} from "./system";
import type {World} from "./world";

export class EntityCommandBufferSystem extends System {
  private _buffer: EntityCommandBuffer = new EntityCommandBuffer();

  public getEntityCommandBuffer(): EntityCommandBuffer {
    return this._buffer;
  }

  protected override systemGroup() {
    return RootSystemGroup;
  }

  override updateAfter(): readonly SystemCtor<System>[] {
    return [SimulationSystemGroup];
  }

  public onUpdate(): void {
    if (this._buffer.isEmpty) return;
    this._buffer.playback(this.entityManager);
  }
}

export function commandBufferOf(world: World): EntityCommandBuffer {
  return world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
}
