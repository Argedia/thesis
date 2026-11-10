import { parseImportedLevelDefinition } from "@thesis/storage";
import { parseLevelValidator } from "../level-validation";

/** Parse a complete JSON level, including any starter document and validator. */
export const parseCommunityLevelText = (text: string) => {
  const level = parseImportedLevelDefinition(JSON.parse(text) as unknown);
  parseLevelValidator(level);
  return level;
};
