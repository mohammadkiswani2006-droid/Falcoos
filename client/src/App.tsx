import { Loader2 } from 'lucide-react';
import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { AdminDataPage } from './pages/AdminDataPage';
import { DirectSchedulePage } from './pages/DirectSchedulePage';
import { EligibilityPage } from './pages/EligibilityPage';
import { GuideQaPage } from './pages/GuideQaPage';
import { HomePage } from './pages/HomePage';
import { PlanUploadPage } from './pages/PlanUploadPage';
import { ScheduleBuilderPage } from './pages/ScheduleBuilderPage';
import { UnionAdvisorPage } from './pages/UnionAdvisorPage';
import { WhatIfPage } from './pages/WhatIfPage';
import { useAppStore } from './store/useAppStore';

export function App() {
  const { lang, dataset, datasetLoading, datasetPreset, loadPresetDataset } = useAppStore();

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    if (!dataset && !datasetLoading) {
      loadPresetDataset(datasetPreset === 'report-sample' ? 'report-sample' : 'main');
    }
  }, [dataset, datasetLoading, datasetPreset, loadPresetDataset]);

  return (
    <BrowserRouter>
      <AppLayout>
        {datasetLoading || !dataset ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-600">
            <Loader2 className="h-8 w-8 animate-spin text-[#0E3D68]" />
            <span className="text-sm font-semibold">
              {lang === 'ar' ? 'جاري تحميل بيانات الفصل ودليل التسجيل...' : 'Loading term data & registration guide...'}
            </span>
          </div>
        ) : (
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/admin" element={<AdminDataPage />} />
            <Route path="/plan" element={<PlanUploadPage />} />
            <Route path="/eligible" element={<EligibilityPage />} />
            <Route path="/schedule" element={<ScheduleBuilderPage />} />
            <Route path="/schedule/:scheduleId" element={<DirectSchedulePage />} />
            <Route path="/qa" element={<GuideQaPage />} />
            <Route path="/what-if" element={<WhatIfPage />} />
            <Route path="/advisor" element={<UnionAdvisorPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </AppLayout>
    </BrowserRouter>
  );
}
