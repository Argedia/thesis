import { JsonLevelRepository, LocalProgressRepository } from "@thesis/storage";
import { NoopAnalyticsRepository } from "./analytics";
import { CompositeLevelRepository } from "./compositeLevelRepository";
import { SupabasePublishedLevelRepository } from "./supabaseLevelRepository";
import { SupabaseAnalyticsRepository } from "./supabaseAnalyticsRepository";
import { SupabaseAccountService } from "./account";
import {
  OfflineFirstProgressRepository,
  SupabaseProgressGateway
} from "./offlineFirstProgressRepository";
import {
  ensureSupabaseAnonymousSession,
  getSupabaseClient,
  isSupabaseConfigured
} from "./supabaseClient";
import type { LevelDefinition } from "@thesis/game-system";
import type { LevelRepository } from "@thesis/storage";
import { t } from "../i18n-helpers";

export const localLevelRepository = new JsonLevelRepository();
const localProgressRepository = new LocalProgressRepository();
const supabaseClient = isSupabaseConfigured ? getSupabaseClient() : null;
export const accountService = new SupabaseAccountService(supabaseClient);
export const progressRepository = new OfflineFirstProgressRepository(
  localProgressRepository,
  supabaseClient ? new SupabaseProgressGateway(supabaseClient) : null,
  () => accountService.getState()
);

const remoteLevelRepository = supabaseClient
  ? new SupabasePublishedLevelRepository(supabaseClient)
  : null;

export const catalogLevelRepository = remoteLevelRepository
  ? new CompositeLevelRepository(localLevelRepository, remoteLevelRepository)
  : localLevelRepository;

const unavailablePublishingRepository: LevelRepository = {
  getLevel: (id) => localLevelRepository.getLevel(id),
  listLevels: () => localLevelRepository.listLevels(),
  importLevel: async (_level: LevelDefinition) => {
    throw new Error(t("settings.accountCloudPublishingUnavailable"));
  }
};

export const publishingLevelRepository = remoteLevelRepository ?? unavailablePublishingRepository;

export const analyticsRepository = isSupabaseConfigured
  ? new SupabaseAnalyticsRepository(supabaseClient!, ensureSupabaseAnonymousSession)
  : new NoopAnalyticsRepository();

export { isSupabaseConfigured, ensureSupabaseAnonymousSession };
