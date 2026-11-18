import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  LevelDefinition,
  LevelSource,
  StructureTag
} from "@thesis/game-system";
import { parseCommunityLevelText } from "./import-level";
import {
  catalogLevelRepository,
  localLevelRepository,
  progressRepository
} from "../../backend";
import {
  filterAndSortLevels,
  toggleFilterValue,
  type DifficultyRangeId,
  type CompletionFilter,
  type SortMode
} from "./catalog";
import { t } from "../../i18n-helpers";

export interface CommunityLevelsCatalogState {
  completedLevelIds: string[];
  completionFilter: CompletionFilter;
  difficultyFilters: DifficultyRangeId[];
  errorMessage: string;
  filteredLevels: LevelDefinition[];
  levels: LevelDefinition[];
  search: string;
  selectedLevel: LevelDefinition | null;
  sortMode: SortMode;
  sourceFilter: LevelSource | "all";
  structureFilters: StructureTag[];
  setCompletionFilter: (value: CompletionFilter) => void;
  setSearch: (value: string) => void;
  setSelectedLevel: (value: LevelDefinition | null) => void;
  setSortMode: (value: SortMode) => void;
  setSourceFilter: (value: LevelSource | "all") => void;
  importLevelFile: (file: File) => Promise<void>;
  importLevelText: (text: string) => Promise<boolean>;
  refreshLevels: () => Promise<void>;
  toggleDifficultyFilter: (difficulty: DifficultyRangeId) => void;
  toggleStructureFilter: (tag: StructureTag) => void;
}

export const useCommunityLevelsCatalog = (): CommunityLevelsCatalogState => {
  const [levels, setLevels] = useState<LevelDefinition[]>([]);
  const [completedLevelIds, setCompletedLevelIds] = useState<string[]>([]);
  const [selectedLevel, setSelectedLevel] = useState<LevelDefinition | null>(null);
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<LevelSource | "all">("all");
  const [structureFilters, setStructureFilters] = useState<StructureTag[]>([]);
  const [difficultyFilters, setDifficultyFilters] = useState<DifficultyRangeId[]>([]);
  const [completionFilter, setCompletionFilter] = useState<CompletionFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("newest");
  const [errorMessage, setErrorMessage] = useState("");
  const latestLoad = useRef(0);

  const loadData = useCallback(async () => {
    const request = ++latestLoad.current;
    const [loadedLevels, progress] = await Promise.all([
      catalogLevelRepository.listLevels(),
      progressRepository.loadProgress()
    ]);
    if (request !== latestLoad.current) return;
    const communityLevels = loadedLevels.filter(
      (level) => level.metadata.catalog === "community"
    );

    setLevels(communityLevels);
    setCompletedLevelIds(progress.completedLevelIds);
    setSelectedLevel((current) => {
      if (current && communityLevels.some((level) => level.id === current.id)) {
        return current;
      }
      return communityLevels[0] ?? null;
    });
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredLevels = useMemo(() => filterAndSortLevels(levels, {
    completedLevelIds,
    completionFilter,
    difficultyFilters,
    search,
    sortMode,
    sourceFilter,
    structureFilters
  }), [
    completedLevelIds,
    completionFilter,
    difficultyFilters,
    levels,
    search,
    sortMode,
    sourceFilter,
    structureFilters
  ]);

  useEffect(() => {
    if (!selectedLevel) return;
    const stillVisible = filteredLevels.find((level) => level.id === selectedLevel.id);
    if (!stillVisible) {
      setSelectedLevel(filteredLevels[0] ?? null);
    }
  }, [filteredLevels, selectedLevel]);

  const toggleStructureFilter = useCallback((tag: StructureTag) => {
    setStructureFilters((current) => toggleFilterValue(current, tag));
  }, []);

  const toggleDifficultyFilter = useCallback((difficulty: DifficultyRangeId) => {
    setDifficultyFilters((current) => toggleFilterValue(current, difficulty));
  }, []);

  const importLevelText = useCallback(async (raw: string): Promise<boolean> => {
    try {
      const normalizedLevel = parseCommunityLevelText(raw);
      await localLevelRepository.importLevel(normalizedLevel);
      setErrorMessage("");
      await loadData();
      setSourceFilter("my-levels");
      setSelectedLevel(normalizedLevel);
      return true;
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : t("preview.importLevelError")
      );
      return false;
    }
  }, [loadData]);

  const importLevelFile = useCallback(async (file: File) => {
    try {
      await importLevelText(await file.text());
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : t("preview.importLevelError"));
    }
  }, [importLevelText]);

  return {
    completedLevelIds,
    completionFilter,
    difficultyFilters,
    errorMessage,
    filteredLevels,
    levels,
    search,
    selectedLevel,
    sortMode,
    sourceFilter,
    structureFilters,
    setCompletionFilter,
    setSearch,
    setSelectedLevel,
    setSortMode,
    setSourceFilter,
    importLevelFile,
    importLevelText,
    refreshLevels: loadData,
    toggleDifficultyFilter,
    toggleStructureFilter
  };
};
