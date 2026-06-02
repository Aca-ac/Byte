import { Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "./components/AppLayout";
import { ParsePage } from "./pages/ParsePage";
import { ImitatePage } from "./pages/ImitatePage";
import { EditPage } from "./pages/EditPage";

export function App() {
  return (
    <AppLayout>
      <Routes>
        <Route path="/" element={<Navigate to="/parse" replace />} />
        <Route path="/parse" element={<ParsePage />} />
        <Route path="/imitate" element={<ImitatePage />} />
        <Route path="/edit" element={<EditPage />} />
        <Route path="*" element={<Navigate to="/parse" replace />} />
      </Routes>
    </AppLayout>
  );
}
