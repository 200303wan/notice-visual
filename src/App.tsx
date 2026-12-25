import React, { Suspense, lazy, useEffect, useState } from 'react';

const AdminStudioPage = lazy(() =>
  import('./pages/AdminStudioPage').then((m) => ({ default: m.AdminStudioPage }))
);
const StudentTaskPage = lazy(() =>
  import('./pages/StudentTaskPage').then((m) => ({ default: m.StudentTaskPage }))
);

function parseStudentTaskId(hash: string): string | null {
  const match = hash.match(/^#\/s\/([^/?#]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

const PageLoader = () => (
  <div className="min-h-screen bg-[#F7F8FA] flex flex-col items-center justify-center gap-3 text-slate-400">
    <div className="w-6 h-6 rounded-full border-2 border-slate-200 border-t-slate-900 animate-spin" />
    <span className="text-xs font-medium tracking-wide">正在加载...</span>
  </div>
);

export function App() {
  const [studentTaskId, setStudentTaskId] = useState<string | null>(() =>
    parseStudentTaskId(window.location.hash)
  );

  useEffect(() => {
    const onHashChange = () => {
      setStudentTaskId(parseStudentTaskId(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // 严格路由隔离 + 懒加载拆包：#/s/:taskId 仅下载极轻量同学端，零加载发起人后台与重型解析库
  if (studentTaskId) {
    return (
      <Suspense fallback={<PageLoader />}>
        <StudentTaskPage taskId={studentTaskId} />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<PageLoader />}>
      <AdminStudioPage />
    </Suspense>
  );
}

export default App;
