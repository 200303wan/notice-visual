import React, { useEffect, useState } from 'react';
import { AdminStudioPage } from './pages/AdminStudioPage';
import { StudentTaskPage } from './pages/StudentTaskPage';

function parseStudentTaskId(hash: string): string | null {
  const match = hash.match(/^#\/s\/([^/?#]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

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

  // 严格路由隔离：#/s/:taskId 永远只渲染【同学只读填报页】，不加载任何发起人后台代码/按钮
  if (studentTaskId) {
    return <StudentTaskPage taskId={studentTaskId} />;
  }

  return <AdminStudioPage />;
}

export default App;
