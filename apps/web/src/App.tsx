import { Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "./components/AppLayout";
import { ProjectsPage } from "./pages/ProjectsPage";
import { UploadPage } from "./pages/UploadPage";
import { AnalyzePage } from "./pages/AnalyzePage";
import { BriefPage } from "./pages/BriefPage";
import { DiagnosisPage } from "./pages/DiagnosisPage";
import { PlanPage } from "./pages/PlanPage";
import { GeneratePage } from "./pages/GeneratePage";
import { EditorPage } from "./pages/EditorPage";
import { ParsePage } from "./pages/ParsePage";
import { ImitatePage } from "./pages/ImitatePage";
import { EditPage } from "./pages/EditPage";
import { AdminPage } from "./pages/AdminPage";

export function App() {
  return (
    <AppLayout>
      <Routes>
        {/* Default → project center */}
        <Route path="/" element={<Navigate to="/projects" replace />} />

        {/* New commercial flow */}
        <Route path="/projects" element={<ProjectsPage />} />
        <Route path="/projects/:id/upload" element={<UploadPage />} />
        <Route path="/projects/:id/analyze" element={<AnalyzePage />} />
        <Route path="/projects/:id/brief" element={<BriefPage />} />
        <Route path="/projects/:id/diagnosis" element={<DiagnosisPage />} />
        <Route path="/projects/:id/plan" element={<PlanPage />} />
        <Route path="/projects/:id/generate" element={<GeneratePage />} />
        <Route path="/projects/:id/editor" element={<EditorPage />} />

        {/* Legacy routes — kept for backward compatibility */}
        <Route path="/parse" element={<ParsePage />} />
        <Route path="/imitate" element={<ImitatePage />} />
        <Route path="/edit" element={<EditPage />} />

        {/* Admin — keep as-is */}
        <Route path="/admin" element={<AdminPage />} />

        {/* Catch-all */}
        <Route path="*" element={<Navigate to="/projects" replace />} />
      </Routes>
    </AppLayout>
  );
}
