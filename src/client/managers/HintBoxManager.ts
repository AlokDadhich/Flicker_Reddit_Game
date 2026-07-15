import Phaser from 'phaser';
import { Box } from '../objects/Box';
import { HINTS } from '../data/Clues';
import { InteractableType } from '../objects/InteractableObject';

export class HintBoxManager {
  private hintMap = new Map<Box, string>();

  /**
   * Every map ships with exactly 5 hint boxes. By default all 5 get a
   * strict one-to-one mapping onto the 5 unique hints for `keyHolderType`
   * — each hint box gets a different hint, and no hint is ever repeated.
   * Hints are drawn exclusively from the true key holder's own clue set,
   * so nothing the player reads ever points at the wrong object.
   *
   * `activeCount` (used by the Freestyle/Maze difficulty ramp — see
   * DifficultyManager) lets fewer than 5 of those boxes actually carry a
   * hint. Which boxes get skipped is randomized along with the hint
   * shuffle, so a lower hint count doesn't just always knock out the same
   * box — the remaining boxes still break normally, they just don't show
   * a clue.
   */
  assign(hintBoxes: Box[], keyHolderType: InteractableType, activeCount = 5): void {
    const hints = Phaser.Utils.Array.Shuffle([...HINTS[keyHolderType]]);
    const shuffledBoxes = Phaser.Utils.Array.Shuffle([...hintBoxes]);
    const clamped = Phaser.Math.Clamp(activeCount, 0, hints.length);
    shuffledBoxes.slice(0, clamped).forEach((box, i) => {
      this.hintMap.set(box, hints[i]);
    });
  }

  /** Returns the clue text if this box is a hint box, otherwise null. */
  getClue(box: Box): string | null {
    return this.hintMap.get(box) ?? null;
  }
}
