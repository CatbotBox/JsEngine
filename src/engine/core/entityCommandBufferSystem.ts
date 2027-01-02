import {System} from "./system";
import {EntityCommandBuffer} from "./entityCommandBuffer";
import {BeforeTranslationSystemGroup} from "./beforeTranslationSystemGroup";
import type {SystemCtor} from "./system";
import type {World} from "./world";

export class EntityCommandBufferSystem extends System {
  private _buffer: EntityCommandBuffer = new EntityCommandBuffer();

  public getEntityCommandBuffer(): EntityCommandBuffer {
    return this._buffer;
  }

  override updateAfter(): readonly SystemCtor<System>[] {
    return [BeforeTranslationSystemGroup];
  }

  public onUpdate(): void {
    if (this._buffer.isEmpty) return;
    this._buffer.playback(this.entityManager);
  }

  protected override onDestroy(): void {
    this._buffer.discard();
  }
}

export function commandBufferOf(world: World): EntityCommandBuffer {
  return world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
}
