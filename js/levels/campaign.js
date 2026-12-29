/**
 * G1454 Granary Caliper — Complete 5-level campaign loader helper.
 */

import { LEVEL_1 } from "./level-1.js";
import { LEVEL_2 } from "./level-2.js";
import { LEVEL_3 } from "./level-3.js";
import { LEVEL_4 } from "./level-4.js";
import { LEVEL_5 } from "./level-5.js";
import { listLevels, registerLevel } from "./registry.js";

export const CAMPAIGN_LEVELS = Object.freeze([
  LEVEL_1,
  LEVEL_2,
  LEVEL_3,
  LEVEL_4,
  LEVEL_5,
]);

export function registerCampaignLevels() {
  for (const level of CAMPAIGN_LEVELS) {
    registerLevel(level, { validate: true });
  }
  return listLevels();
}
