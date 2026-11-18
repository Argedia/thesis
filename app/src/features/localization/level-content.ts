import type { LevelDefinition } from "@thesis/game-system";
import type { SupportedLanguage } from "../../i18n";

export type LocalizedLevelText = {
  title: string;
  description?: string;
  isTranslated: boolean;
  originalLanguage?: SupportedLanguage;
};

/**
 * Resolves display text only. Program source, IDs, operation names, and
 * validator content deliberately remain untouched.
 */
export const getLocalizedLevelText = (
  level: LevelDefinition,
  language: SupportedLanguage
): LocalizedLevelText => {
  const translated = level.metadata.translations?.[language];
  const originalLanguage = level.metadata.contentLanguage;

  if (translated && originalLanguage && originalLanguage !== language) {
    return {
      title: translated.title,
      description: translated.description ?? level.metadata.description,
      isTranslated: true,
      originalLanguage
    };
  }

  return {
    title: level.title,
    description: level.metadata.description,
    isTranslated: false,
    originalLanguage
  };
};

export const getOriginalLevelText = (level: LevelDefinition): LocalizedLevelText => ({
  title: level.title,
  description: level.metadata.description,
  isTranslated: false,
  originalLanguage: level.metadata.contentLanguage
});
