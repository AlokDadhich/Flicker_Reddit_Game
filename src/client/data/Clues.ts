import { InteractableType } from '../objects/InteractableObject';

/**
 * Each interactable type has exactly 5 hints that describe ONLY that
 * object. A hint for a given type will only ever be shown to the player
 * when that specific object is the one holding the key — see
 * HintBoxManager, which pulls exclusively from the true key holder's
 * type when assigning clues to hint boxes.
 */
export const HINTS: Record<InteractableType, string[]> = {
  [InteractableType.GENERATOR]: [
    "The room would fall silent without it.",
    "Power sleeps within its steel heart.",
    "Its endless hum is easy to ignore.",
    "It was built to feed everything except itself.",
    "Darkness wins the moment it stops.",
  ],
  [InteractableType.MAILBOX]: [
    "It waits for words that may never come.",
    "Forgotten messages call it home.",
    "It guards stories without reading them.",
    "Its mouth is always open to strangers.",
    "Letters remember it long after people don't.",
  ],
  [InteractableType.BOOKSHELF]: [
    "It remembers every story without speaking.",
    "Knowledge gathers dust upon it.",
    "Its treasures are read, not worn.",
    "Silence is its favorite language.",
    "Every shelf carries someone else's thoughts.",
  ],
  [InteractableType.BARREL]: [
    "Round enough to roll, heavy enough to stay.",
    "It has carried more than water.",
    "Its wooden skin hides countless journeys.",
    "Empty or full, it always feels heavy.",
    "Time leaves rings upon its body.",
  ],
  [InteractableType.LOCKER]: [
    "Steel doors keep secrets better than people.",
    "Many have opened it, few remember why.",
    "It was built to protect, not welcome.",
    "Cold metal guards forgotten belongings.",
    "Its silence is locked away.",
  ],
  [InteractableType.COMPUTER]: [
    "Its thoughts ended long ago.",
    "The screen watches, even when asleep.",
    "It remembers faster than people do.",
    "Electric dreams once lived here.",
    "It speaks only in light.",
  ],
  [InteractableType.STATUE]: [
    "It has watched every escape without moving.",
    "Stone remembers longer than flesh.",
    "It judges every visitor equally.",
    "Time carved patience into its face.",
    "Its footsteps were forgotten centuries ago.",
  ],
  [InteractableType.VENDING_MACHINE]: [
    "It trades hunger for coins.",
    "Its shelves tempt without speaking.",
    "Patience unlocks its gifts.",
    "Glass hides every promise.",
    "It never eats what it offers.",
  ],
  [InteractableType.CABINET]: [
    "Drawers remember careful hands.",
    "Order lives behind its doors.",
    "It keeps what others lose.",
    "Its shelves prefer silence.",
    "Everything inside has a place.",
  ],
  [InteractableType.WORKBENCH]: [
    "Creation always begins here.",
    "Scars of labor cover its surface.",
    "It knows tools better than people.",
    "Broken things often meet it first.",
    "Every mark tells a story of work.",
  ],
  [InteractableType.TOOL_CHEST]: [
    "It feeds every craftsman's hands.",
    "Its weight comes from usefulness.",
    "Order hides beneath heavy steel.",
    "It carries solutions, not answers.",
    "Every drawer has earned its scratches.",
  ],
  [InteractableType.CHAIR]: [
    "It exists for those who choose to rest.",
    "It has carried countless conversations.",
    "It patiently waits for company.",
    "Its purpose disappears when empty.",
    "It never walks despite having four legs.",
  ],
  [InteractableType.TABLE]: [
    "Many stories begin upon its surface.",
    "It supports without asking.",
    "Everything placed upon it eventually leaves.",
    "Meals, maps, and memories all meet here.",
    "Its strength is rarely noticed.",
  ],
  [InteractableType.BENCH]: [
    "It welcomes strangers equally.",
    "Rest is its only purpose.",
    "It has watched countless footsteps pass.",
    "Conversations begin here without invitation.",
    "It belongs wherever people pause.",
  ],
  [InteractableType.FOUNTAIN]: [
    "Its voice is flowing water.",
    "Stillness would betray its purpose.",
    "It gives without keeping.",
    "Stone and water live together here.",
    "Every drop remembers the last.",
  ],
  [InteractableType.TREE]: [
    "Its roots know more than its branches.",
    "Time grows upward here.",
    "It breathes without lungs.",
    "Birds visit more often than people.",
    "Its shadow changes but never leaves.",
  ],
  [InteractableType.CAR]: [
    "It was built to leave, yet remains.",
    "Its wheels dream of roads.",
    "Motion sleeps beneath its shell.",
    "Its journey ended before yours began.",
    "It remembers destinations better than names.",
  ],
  [InteractableType.SHELF]: [
    "It exists to lift others.",
    "Its value depends on what it carries.",
    "Empty space is its greatest possession.",
    "Things forgotten often end up here.",
    "It quietly bears every burden.",
  ],
  [InteractableType.PLANT_POT]: [
    "Life grows from quiet patience.",
    "Roots hide where eyes cannot.",
    "It nurtures without moving.",
    "Leaves speak louder than stone.",
    "Growth begins beneath the surface.",
  ],
  [InteractableType.SERVER_RACK]: [
    "A thousand silent conversations pass through it.",
    "It breathes in electricity.",
    "Its heartbeat is measured in blinking lights.",
    "It remembers what people forget.",
    "Invisible roads begin inside.",
  ],
};
