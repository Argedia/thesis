import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { useTranslation } from "react-i18next";
import { Screen } from "@thesis/ui-editor";
import { Cloud, DatabaseBackup, Languages, MonitorCog, RotateCcw, SlidersHorizontal, Trash2 } from "lucide-react";
import { getAppLanguage, setAppLanguage, type SupportedLanguage } from "../i18n";
import { APP_ROUTES } from "../types/routes";
import { ScreenHeader } from "./ui/ScreenHeader";
import { Button } from "./ui/Button";
import { TextInput } from "./ui/TextInput";
import { StatusMessage } from "./ui/StatusMessage";
import { getRunLineDelayMs, setRunLineDelayMs } from "../features/settings/execution-speed";
import { tutorialAnchorProps } from "../features/tutorial/anchors";
import {
  ALL_LOCAL_STORAGE_KEYS,
  EDITOR_DRAFTS_STORAGE_KEY,
  IMPORTED_LEVELS_STORAGE_KEY,
  PROGRESS_STORAGE_KEY,
  UI_PREFERENCES_STORAGE_KEY
} from "../features/settings/local-storage-keys";
import { accountService, isSupabaseConfigured, progressRepository } from "../backend";
import type { AccountState } from "../backend/account";

interface LocalBackupPayload {
  version: 1;
  createdAt: string;
  keys: Partial<Record<(typeof ALL_LOCAL_STORAGE_KEYS)[number], string>>;
}

const formatNow = (): string => new Date().toISOString().replace(/[:.]/g, "-");

export function SettingsScreen() {
  const { t } = useTranslation();
  const currentLanguage = getAppLanguage();
  const [lineDelayMs, setLineDelayMsState] = useState<number>(() => getRunLineDelayMs());
  const [statusMessage, setStatusMessage] = useState("");
  const [accountState, setAccountState] = useState<AccountState>(
    isSupabaseConfigured ? { status: "guest" } : { status: "unavailable" }
  );
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [otpRequested, setOtpRequested] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void accountService.getState().then(setAccountState).catch(() => {
      setAccountState(isSupabaseConfigured ? { status: "guest" } : { status: "unavailable" });
    });
  }, []);

  const localStorageStats = useMemo(
    () => ({
      drafts: window.localStorage.getItem(EDITOR_DRAFTS_STORAGE_KEY) ? t("settings.yes") : t("settings.no"),
      progress: window.localStorage.getItem(PROGRESS_STORAGE_KEY) ? t("settings.yes") : t("settings.no"),
      publishedLevels: window.localStorage.getItem(IMPORTED_LEVELS_STORAGE_KEY) ? t("settings.yes") : t("settings.no")
    }),
    [statusMessage, t]
  );

  const handleLanguageChange = (language: SupportedLanguage) => {
    void setAppLanguage(language);
  };

  const resetUiLayout = () => {
    if (!window.confirm(t("settings.confirmResetLayout"))) {
      return;
    }
    window.localStorage.removeItem(UI_PREFERENCES_STORAGE_KEY);
    setStatusMessage(t("settings.statusLayoutReset"));
  };

  const handleRunDelayChange = (nextRaw: string) => {
    const parsed = Number(nextRaw);
    if (!Number.isFinite(parsed)) return;
    const normalized = setRunLineDelayMs(parsed);
    setLineDelayMsState(normalized);
    setStatusMessage(t("settings.statusSpeedUpdated", { ms: normalized }));
  };

  const exportLocalData = () => {
    const keys: LocalBackupPayload["keys"] = {};
    ALL_LOCAL_STORAGE_KEYS.forEach((key) => {
      const value = window.localStorage.getItem(key);
      if (value !== null) {
        keys[key] = value;
      }
    });
    const payload: LocalBackupPayload = {
      version: 1,
      createdAt: new Date().toISOString(),
      keys
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = window.URL.createObjectURL(blob);
    const anchor = window.document.createElement("a");
    anchor.href = url;
    anchor.download = `vds-local-backup-${formatNow()}.json`;
    window.document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.URL.revokeObjectURL(url);
    setStatusMessage(t("settings.statusBackupExported"));
  };

  const importLocalData = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as Partial<LocalBackupPayload>;
      if (parsed?.version !== 1 || !parsed.keys || typeof parsed.keys !== "object") {
        throw new Error(t("settings.errorInvalidBackup"));
      }
      if (!window.confirm(t("settings.confirmImportBackup"))) {
        return;
      }
      ALL_LOCAL_STORAGE_KEYS.forEach((key) => {
        const nextValue = parsed.keys?.[key];
        if (typeof nextValue === "string") {
          window.localStorage.setItem(key, nextValue);
        } else {
          window.localStorage.removeItem(key);
        }
      });
      setStatusMessage(t("settings.statusBackupImported"));
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : t("settings.errorImportFailed"));
    }
  };

  const clearProgress = () => {
    if (!window.confirm(t("settings.confirmClearProgress"))) return;
    window.localStorage.removeItem(PROGRESS_STORAGE_KEY);
    setStatusMessage(t("settings.statusProgressCleared"));
  };

  const clearDrafts = () => {
    if (!window.confirm(t("settings.confirmClearDrafts"))) return;
    window.localStorage.removeItem(EDITOR_DRAFTS_STORAGE_KEY);
    setStatusMessage(t("settings.statusDraftsCleared"));
  };

  const resetAllLocalData = () => {
    if (!window.confirm(t("settings.confirmResetAll"))) return;
    ALL_LOCAL_STORAGE_KEYS.forEach((key) => window.localStorage.removeItem(key));
    setStatusMessage(t("settings.statusAllReset"));
  };

  const requestOtp = async () => {
    setAccountBusy(true);
    try {
      await accountService.requestEmailOtp(email);
      setOtpRequested(true);
      setStatusMessage(t("settings.accountOtpSent"));
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : t("settings.accountError"));
    } finally {
      setAccountBusy(false);
    }
  };

  const verifyOtp = async () => {
    setAccountBusy(true);
    try {
      const nextAccount = await accountService.verifyEmailOtp(email, otp);
      setAccountState(nextAccount);
      setOtpRequested(false);
      setOtp("");
      await progressRepository.loadProgress();
      setStatusMessage(t("settings.accountSignedIn"));
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : t("settings.accountError"));
    } finally {
      setAccountBusy(false);
    }
  };

  const signOut = async () => {
    setAccountBusy(true);
    try {
      await accountService.signOut();
      setAccountState({ status: "guest" });
      setStatusMessage(t("settings.accountSignedOut"));
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : t("settings.accountError"));
    } finally {
      setAccountBusy(false);
    }
  };

  return (
    <Screen mode="editor">
      <div className="settings-shell">
        <ScreenHeader
          backLabel={t("menu.menuLabel")}
          backTo={APP_ROUTES.home}
          eyebrow={t("settings.sharedSettings")}
          title={t("settings.title")}
          className="settings-topbar"
          tutorialAnchorId="settings-topbar"
        />

        <section className="settings-layout" aria-label={t("settings.title")}>
          <section className="settings-section" aria-labelledby="settings-account-title">
            <div className="settings-section-intro">
              <Cloud aria-hidden="true" />
              <div>
                <h2 id="settings-account-title">{t("settings.accountTitle")}</h2>
                <p>{t("settings.accountDescription")}</p>
              </div>
            </div>
            <div className="settings-section-content settings-account-content">
              {accountState.status === "authenticated" ? (
                <>
                  <p className="settings-meta-line">
                    {t("settings.accountSignedInAs", { email: accountState.email })}
                  </p>
                  <Button variant="secondary" disabled={accountBusy} onClick={() => void signOut()}>
                    {t("settings.accountSignOut")}
                  </Button>
                </>
              ) : accountState.status === "unavailable" ? (
                <p className="settings-meta-line">{t("settings.accountUnavailable")}</p>
              ) : (
                <>
                  <p className="settings-meta-line">{t("settings.accountOptional")}</p>
                  <label className="settings-field">
                    <span>{t("settings.accountEmail")}</span>
                    <TextInput type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
                  </label>
                  {otpRequested ? (
                    <label className="settings-field">
                      <span>{t("settings.accountOtp")}</span>
                      <TextInput inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={(event) => setOtp(event.target.value)} />
                    </label>
                  ) : null}
                  <Button
                    variant="primary"
                    disabled={accountBusy || !email.trim() || (otpRequested && !otp.trim())}
                    onClick={() => void (otpRequested ? verifyOtp() : requestOtp())}
                  >
                    {otpRequested ? t("settings.accountVerify") : t("settings.accountRequestOtp")}
                  </Button>
                </>
              )}
            </div>
          </section>

          <div {...tutorialAnchorProps("settings-preferences")}>
            <section className="settings-section" aria-labelledby="settings-preferences-title">
              <div className="settings-section-intro">
                <Languages aria-hidden="true" />
                <div>
                  <h2 id="settings-preferences-title">{t("settings.preferences")}</h2>
                  <p>{t("settings.preferencesDescription")}</p>
                </div>
              </div>
              <div className="settings-section-content">
                <div className="settings-control-copy">
                  <h3>{t("language")}</h3>
                  <p>{t("settings.languageDescription")}</p>
                </div>
                <div className="app-language-options" role="group" aria-label={t("language")}>
                  {(["es", "en"] as const).map((language) => (
                    <button
                      key={language}
                      type="button"
                      className={`app-language-button${currentLanguage === language ? " active" : ""}`}
                      aria-label={`${t("language")}: ${t(`languages.${language}`)}`}
                      aria-pressed={currentLanguage === language}
                      onClick={() => handleLanguageChange(language)}
                    >
                      {language.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </div>

          <section className="settings-section" aria-labelledby="settings-interface-title">
            <div className="settings-section-intro">
              <MonitorCog aria-hidden="true" />
              <div>
                <h2 id="settings-interface-title">{t("settings.interface")}</h2>
                <p>{t("settings.interfaceDescription")}</p>
              </div>
            </div>
            <div className="settings-section-content">
              <div className="settings-control-copy">
                <h3>{t("settings.resetLayout")}</h3>
                <p>{t("settings.resetLayoutDescription")}</p>
              </div>
              <Button variant="secondary" onClick={resetUiLayout}>
                <RotateCcw size={18} aria-hidden="true" />
                {t("settings.resetLayout")}
              </Button>
            </div>
          </section>

          <div {...tutorialAnchorProps("settings-execution")}>
            <section className="settings-section" aria-labelledby="settings-execution-title">
              <div className="settings-section-intro">
                <SlidersHorizontal aria-hidden="true" />
                <div>
                  <h2 id="settings-execution-title">{t("settings.execution")}</h2>
                  <p>{t("settings.executionDescription")}</p>
                </div>
              </div>
              <div className="settings-section-content settings-execution-content">
                <div className="settings-control-copy">
                  <h3>{t("settings.lineDelayMs")}</h3>
                  <p>{t("settings.lineDelayDescription")}</p>
                </div>
                <label className="settings-field">
                  <TextInput
                    type="number"
                    min={100}
                    max={5000}
                    step={100}
                    value={lineDelayMs}
                    onChange={(event) => handleRunDelayChange(event.target.value)}
                  />
                </label>
              </div>
            </section>
          </div>

          <div className="settings-section-wrap--data" {...tutorialAnchorProps("settings-local-data")}>
            <section className="settings-section settings-section--data" aria-labelledby="settings-data-title">
              <div className="settings-section-intro">
                <DatabaseBackup aria-hidden="true" />
                <div>
                  <h2 id="settings-data-title">{t("settings.localData")}</h2>
                  <p>{t("settings.localDataDescription")}</p>
                </div>
              </div>
              <div className="settings-section-content settings-data-content">
                <p className="settings-meta-line">
                  {t("settings.localDataStatus")}: {t("settings.localDataStatusDetail", { drafts: localStorageStats.drafts, progress: localStorageStats.progress, levels: localStorageStats.publishedLevels })}
                </p>
                <div className="settings-backup-actions">
                  <Button variant="primary" onClick={exportLocalData}>{t("settings.exportBackup")}</Button>
                  <Button variant="secondary" onClick={() => importInputRef.current?.click()}>{t("settings.importBackup")}</Button>
                </div>
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(event) => void importLocalData(event)}
                  hidden
                />
                <section className="settings-danger-zone" aria-labelledby="settings-danger-title">
                  <div className="settings-danger-zone__heading">
                    <Trash2 size={20} aria-hidden="true" />
                    <div>
                      <h3 id="settings-danger-title">{t("settings.dangerZone")}</h3>
                      <p>{t("settings.dangerZoneDescription")}</p>
                    </div>
                  </div>
                  <div className="settings-danger-actions">
                    <div><h4>{t("settings.clearProgress")}</h4><p>{t("settings.clearProgressDescription")}</p></div>
                    <Button variant="danger" onClick={clearProgress}>{t("settings.clearProgress")}</Button>
                    <div><h4>{t("settings.clearDrafts")}</h4><p>{t("settings.clearDraftsDescription")}</p></div>
                    <Button variant="danger" onClick={clearDrafts}>{t("settings.clearDrafts")}</Button>
                    <div><h4>{t("settings.resetAllLocalData")}</h4><p>{t("settings.resetAllDescription")}</p></div>
                    <Button variant="danger" onClick={resetAllLocalData}>{t("settings.resetAllLocalData")}</Button>
                  </div>
                </section>
              </div>
            </section>
          </div>
        </section>

        {statusMessage ? <StatusMessage className="level-editor-status">{statusMessage}</StatusMessage> : null}
      </div>
    </Screen>
  );
}
