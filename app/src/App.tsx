import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { useTranslation } from "react-i18next";
import { APP_ROUTES } from "./types/routes";

const CampaignScreen = lazy(() => import("./components/CampaignScreen").then(({ CampaignScreen }) => ({ default: CampaignScreen })));
const CommunityLevelsScreen = lazy(() => import("./components/CommunityLevelsScreen").then(({ CommunityLevelsScreen }) => ({ default: CommunityLevelsScreen })));
const EditorDraftsScreen = lazy(() => import("./components/EditorDraftsScreen").then(({ EditorDraftsScreen }) => ({ default: EditorDraftsScreen })));
const EditorShell = lazy(() => import("./components/EditorShell").then(({ EditorShell }) => ({ default: EditorShell })));
const MainMenuScreen = lazy(() => import("./components/MainMenuScreen").then(({ MainMenuScreen }) => ({ default: MainMenuScreen })));
const SettingsScreen = lazy(() => import("./components/SettingsScreen").then(({ SettingsScreen }) => ({ default: SettingsScreen })));
const PlayLevelScreen = lazy(() => import("./features/play-ui/PlayLevelScreen").then(({ PlayLevelScreen }) => ({ default: PlayLevelScreen })));

function RouteFallback() {
	const { t } = useTranslation();
	return <main className="app-route-loading" role="status">{t("common.loadingLevel")}</main>;
}

export function App() {
	return (
		<Suspense fallback={<RouteFallback />}>
		<Routes>
			<Route element={<AppShell />}>
				<Route path={APP_ROUTES.home} element={<MainMenuScreen />} />
				<Route path={APP_ROUTES.play} element={<CommunityLevelsScreen />} />
				<Route path={`${APP_ROUTES.play}/:levelId`} element={<PlayLevelScreen />} />
				<Route path={APP_ROUTES.campaign} element={<CampaignScreen />} />
				<Route path={APP_ROUTES.editor} element={<EditorDraftsScreen />} />
				<Route path={`${APP_ROUTES.editor}/:draftId`} element={<EditorShell />} />
				<Route path={APP_ROUTES.settings} element={<SettingsScreen />} />
				<Route path="*" element={<Navigate to={APP_ROUTES.home} replace />} />
			</Route>
		</Routes>
		</Suspense>
	);
}
