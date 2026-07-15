import Phaser from 'phaser';
import { InteractableObject, InteractableType } from '../objects/InteractableObject';
import { Key } from '../objects/Key';
import { Door } from '../objects/Door';

const PICKUP_DELAY_MS = 900; // key can't be collected for a moment after spawning

export class KeyManager {
  private scene: Phaser.Scene;
  private door: Door;
  private keyHolder: InteractableObject;
  private activeKey: Key | null = null;
  private keyCollected = false;

  private collectableAt = 0;

  private justSpawnedKey = false;
  private justCollectedKey = false;

  constructor(
    scene: Phaser.Scene,
    interactables: InteractableObject[],
    door: Door,
    keyHolderType: InteractableType,
  ) {
    this.scene = scene;
    this.door = door;
    // The map itself designates which object holds the key — find that
    // exact instance rather than picking one at random.
    this.keyHolder = interactables.find(o => o.type === keyHolderType)
      ?? Phaser.Utils.Array.GetRandom(interactables);
    this.keyHolder.hasKey = true;
  }

  get hasKeyBeenCollected(): boolean { return this.keyCollected; }
  get activeKeyPickup(): Key | null { return this.activeKey; }

  /** The exact object type the key is hidden behind — used to pick matching hints. */
  get keyHolderType(): InteractableType { return this.keyHolder.type; }

  /** Cleans up any key currently dropped in the world (used on room reset). */
  cancelActiveKey(): void {
    this.activeKey?.destroy();
    this.activeKey = null;
  }

  /** Call after InteractableObject.search() returns true (i.e. it held the key). */
  onKeyHolderSearched(): void {
    this.activeKey = new Key(this.scene, this.keyHolder.centerX, this.keyHolder.centerY);
    this.collectableAt = this.scene.time.now + PICKUP_DELAY_MS;
    this.justSpawnedKey = true;
  }

  update(delta: number): void {
    this.activeKey?.update(delta);
  }

  /** Call when player overlaps the active key pickup. */
  tryCollectKey(playerX: number, playerY: number, radius = 36): void {
    if (!this.activeKey || this.activeKey.collected) return;
    if (this.scene.time.now < this.collectableAt) return; // still in delay window

    const dist = Phaser.Math.Distance.Between(playerX, playerY, this.activeKey.x, this.activeKey.y);
    if (dist <= radius) {
      this.activeKey.collected = true;
      this.activeKey.destroy();
      this.activeKey = null;
      this.keyCollected = true;
      this.justCollectedKey = true;
      this.door.unlock();
    }
  }

  /** Returns true once, right after the key spawns, then resets. */
  consumeKeySpawnedFlag(): boolean {
    if (!this.justSpawnedKey) return false;
    this.justSpawnedKey = false;
    return true;
  }

  /** Returns true once, right after the key is collected, then resets. */
  consumeKeyCollectedFlag(): boolean {
    if (!this.justCollectedKey) return false;
    this.justCollectedKey = false;
    return true;
  }
}