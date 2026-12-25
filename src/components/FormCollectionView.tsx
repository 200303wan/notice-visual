import React, { useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  Trash2,
  Plus,
  ImagePlus,
  Download,
  FolderArchive,
  Users,
  Sliders,
  ClipboardCheck,
  Wand2,
} from 'lucide-react';
import { NoticeData } from '../types/notice';
import { FormField, FormFieldType, FormSubmission, UploadedImageItem } from '../types/form';
import {
  buildDefaultFieldsForNotice,
  exportSummaryExcel,
  exportSummaryZipWithImages,
  parseExcelTemplate,
} from '../utils/excelBridge';

interface FormCollectionViewProps {
  notice: NoticeData;
  onSyncTableHeaders?: (headers: string[], sampleRow: string[]) => void;
}

type SubMode = 'fill' | 'summary' | 'design';

const STORAGE_PREFIX = 'notice_visual_submissions_';

function formatSemicolon(raw: string): string {
  return raw
    .trim()
    .split(/[\s,，、；;/|]+/)
    .filter(Boolean)
    .join(';');
}

function readFileAsCompressedDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1280;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => resolve(String(reader.result));
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export const FormCollectionView: React.FC<FormCollectionViewProps> = ({
  notice,
  onSyncTableHeaders,
}) => {
  const [subMode, setSubMode] = useState<SubMode>('fill');
  const [fields, setFields] = useState<FormField[]>(() => buildDefaultFieldsForNotice(notice));
  const [sheetName, setSheetName] = useState<string>(notice.attachment || '汇总表');
  const [importedFileName, setImportedFileName] = useState<string>('');

  // 表单填写状态
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [formImages, setFormImages] = useState<Record<string, UploadedImageItem[]>>({});
  const [submitBanner, setSubmitBanner] = useState<string>('');

  // 已汇总记录
  const [submissions, setSubmissions] = useState<FormSubmission[]>([]);
  const [syncMode, setSyncMode] = useState<'server' | 'local'>('local');

  // 当切换通知时重置默认字段并加载对应汇总记录
  useEffect(() => {
    const defaults = buildDefaultFieldsForNotice(notice);
    setFields(defaults);
    setSheetName(notice.attachment || notice.title || '汇总表');
    setImportedFileName('');

    const initVals: Record<string, string> = {};
    defaults.forEach((f) => {
      if (f.defaultValue) initVals[f.id] = f.defaultValue;
    });
    setFormValues(initVals);
    setFormImages({});

    // 优先尝试从本地/局域网后端拉取，无后端时自动读 localStorage
    (async () => {
      try {
        const res = await fetch(`/api/submissions?noticeId=${encodeURIComponent(notice.id)}`);
        if (res.ok) {
          const data = await res.json();
          if (data.ok && Array.isArray(data.items)) {
            setSubmissions(data.items);
            setSyncMode('server');
            return;
          }
        }
      } catch {
        // fallback to localStorage
      }
      setSyncMode('local');
      try {
        const saved = localStorage.getItem(STORAGE_PREFIX + notice.id);
        setSubmissions(saved ? JSON.parse(saved) : []);
      } catch {
        setSubmissions([]);
      }
    })();
  }, [notice.id]);

  const saveLocalSubmissions = (list: FormSubmission[]) => {
    try {
      localStorage.setItem(STORAGE_PREFIX + notice.id, JSON.stringify(list));
    } catch {
      // ignore quota error
    }
  };

  // 上传老师原 Excel 表自动生成字段
  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseExcelTemplate(file);
      setFields(parsed.fields);
      setSheetName(parsed.sheetName || file.name);
      setImportedFileName(file.name);

      const initVals: Record<string, string> = {};
      parsed.fields.forEach((f) => {
        if (f.defaultValue) initVals[f.id] = f.defaultValue;
      });
      setFormValues(initVals);
      setFormImages({});

      if (onSyncTableHeaders && parsed.headers.length > 0) {
        onSyncTableHeaders(
          parsed.headers.slice(0, 5),
          parsed.headers.slice(0, 5).map((_, idx) => parsed.sampleRow[idx] || '按要求填写')
        );
      }

      setSubmitBanner(
        `✅ 已导入原表《${file.name}》，自动识别 ${parsed.headers.length} 个表格列并生成在线表单！`
      );
      setSubMode('fill');
    } catch (err) {
      alert('读取 Excel 失败：' + (err instanceof Error ? err.message : String(err)));
    } finally {
      e.target.value = '';
    }
  };

  // 图片上传处理
  const handleImagePick = async (fieldId: string, files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added: UploadedImageItem[] = [];
    for (const file of Array.from(files)) {
      const dataUrl = await readFileAsCompressedDataUrl(file);
      added.push({ name: file.name, dataUrl });
    }
    setFormImages((prev) => ({
      ...prev,
      [fieldId]: [...(prev[fieldId] || []), ...added],
    }));
  };

  // 提交表单 → 连通至汇总表
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // 校验必填项
    for (const f of fields) {
      if (!f.required) continue;
      if (f.type === 'image') {
        if (!formImages[f.id] || formImages[f.id].length === 0) {
          alert(`请先上传必填图片：${f.label}`);
          return;
        }
      } else if (!String(formValues[f.id] || '').trim()) {
        alert(`请先填写必填项：${f.label}`);
        return;
      }
    }

    // 对 semicolon_list 字段自动做一次英文分号清洗
    const cleanedValues: Record<string, string> = {};
    fields.forEach((f) => {
      if (f.type === 'image') return;
      const raw = formValues[f.id] ?? '';
      cleanedValues[f.id] = f.type === 'semicolon_list' ? formatSemicolon(raw) : raw.trim();
    });

    const newSub: FormSubmission = {
      id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      noticeId: notice.id,
      submittedAt: new Date().toLocaleString('zh-CN', { hour12: false }),
      values: cleanedValues,
      images: formImages,
    };

    const nextList = [...submissions, newSub];
    setSubmissions(nextList);
    saveLocalSubmissions(nextList);

    if (syncMode === 'server') {
      try {
        await fetch('/api/submissions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ submission: newSub }),
        });
      } catch {
        // already saved locally
      }
    }

    // 重置表单（保留默认值）
    const resetVals: Record<string, string> = {};
    fields.forEach((f) => {
      if (f.defaultValue) resetVals[f.id] = f.defaultValue;
    });
    setFormValues(resetVals);
    setFormImages({});
    setSubmitBanner(`🎉 提交成功！已自动写入汇总表（当前共汇总 ${nextList.length} 条记录）。`);
  };

  const handleDeleteSubmission = async (id: string) => {
    const nextList = submissions.filter((s) => s.id !== id);
    setSubmissions(nextList);
    saveLocalSubmissions(nextList);
    if (syncMode === 'server') {
      try {
        await fetch(`/api/submissions/${encodeURIComponent(id)}`, { method: 'DELETE' });
      } catch {
        // ignore
      }
    }
  };

  const totalImagesCount = submissions.reduce(
    (sum, s) =>
      sum + Object.values(s.images).reduce((inner, arr) => inner + (arr?.length || 0), 0),
    0
  );

  return (
    <div className="flex flex-col h-full">
      {/* 顶部子模式切换 + 导入原表 */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
          <button
            onClick={() => setSubMode('fill')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              subMode === 'fill'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5 text-blue-600" />
            同学在线填表
          </button>
          <button
            onClick={() => setSubMode('summary')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              subMode === 'summary'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-emerald-600" />
            老师汇总台 ({submissions.length})
          </button>
          <button
            onClick={() => setSubMode('design')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              subMode === 'design'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sliders className="w-3.5 h-3.5 text-amber-600" />
            表格字段/收集项
          </button>
        </div>

        <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition cursor-pointer">
          <Upload className="w-3.5 h-3.5" />
          导入老师原表 (.xls/.xlsx)
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleExcelUpload}
            className="hidden"
          />
        </label>
      </div>

      {submitBanner && (
        <div className="mb-3 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {submitBanner}
          </span>
          <button
            onClick={() => setSubmitBanner('')}
            className="text-emerald-600 hover:text-emerald-900 text-[11px] cursor-pointer"
          >
            关闭
          </button>
        </div>
      )}

      {/* 子视图 1：同学在线填表（免打开 Excel，支持图片与个人信息） */}
      {subMode === 'fill' && (
        <div className="flex-1 overflow-y-auto pr-1">
          <form
            onSubmit={handleSubmit}
            className="max-w-[560px] mx-auto bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  {importedFileName || notice.attachment || notice.title}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  填完直接汇总进老师表格，无需下载或手动编辑 Excel
                </p>
              </div>
              <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-blue-100 text-blue-800 shrink-0">
                {syncMode === 'server' ? '🟢 已连通汇总服务' : '🟡 浏览器本地汇总'}
              </span>
            </div>

            {fields.map((field) => (
              <div key={field.id} className="bg-white rounded-xl p-3 border border-slate-200/80">
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  {field.label}
                  {field.required && <span className="text-rose-500 ml-1">*</span>}
                </label>
                {field.helperText && (
                  <p className="text-[11px] text-slate-500 mb-1.5">{field.helperText}</p>
                )}

                {field.type === 'select' ? (
                  <select
                    value={formValues[field.id] || ''}
                    onChange={(e) =>
                      setFormValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">-- 请选择 --</option>
                    {(field.options || []).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : field.type === 'semicolon_list' ? (
                  <div className="space-y-1.5">
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={formValues[field.id] || ''}
                        onChange={(e) =>
                          setFormValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                        }
                        onBlur={(e) =>
                          setFormValues((prev) => ({
                            ...prev,
                            [field.id]: formatSemicolon(e.target.value),
                          }))
                        }
                        placeholder={field.placeholder}
                        className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setFormValues((prev) => ({
                            ...prev,
                            [field.id]: formatSemicolon(prev[field.id] || ''),
                          }))
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Wand2 className="w-3 h-3" /> 转英文 ;
                      </button>
                    </div>
                  </div>
                ) : field.type === 'image' ? (
                  <div>
                    <label className="flex items-center justify-center gap-2 py-4 px-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-blue-400 bg-slate-50 hover:bg-blue-50/40 text-xs font-semibold text-slate-600 transition cursor-pointer">
                      <ImagePlus className="w-4 h-4 text-blue-600" />
                      <span>点击选择或拍照上传图片（可多选）</span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={(e) => handleImagePick(field.id, e.target.files)}
                        className="hidden"
                      />
                    </label>
                    {(formImages[field.id] || []).length > 0 && (
                      <div className="mt-2 grid grid-cols-3 gap-2">
                        {(formImages[field.id] || []).map((img, i) => (
                          <div
                            key={i}
                            className="relative group rounded-lg overflow-hidden border border-slate-200 bg-slate-100 aspect-square"
                          >
                            <img
                              src={img.dataUrl}
                              alt={img.name}
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setFormImages((prev) => ({
                                  ...prev,
                                  [field.id]: (prev[field.id] || []).filter((_, idx) => idx !== i),
                                }))
                              }
                              className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white text-[10px] flex items-center justify-center cursor-pointer"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <input
                    type={field.type === 'date' ? 'date' : field.type === 'phone' ? 'tel' : 'text'}
                    value={formValues[field.id] || ''}
                    onChange={(e) =>
                      setFormValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                    }
                    placeholder={field.placeholder}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                )}
              </div>
            ))}

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold shadow-sm transition cursor-pointer"
            >
              ✅ 提交信息并自动写入汇总表
            </button>
          </form>
        </div>
      )}

      {/* 子视图 2：老师汇总台（查看所有提交 + 一键导出汇总 Excel / ZIP 图片包） */}
      {subMode === 'summary' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div className="text-xs text-slate-700">
              已收集 <span className="font-black text-blue-600 text-sm">{submissions.length}</span>{' '}
              条学生填报，共{' '}
              <span className="font-black text-emerald-600 text-sm">{totalImagesCount}</span> 张图片
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() =>
                  exportSummaryExcel(fields, submissions, notice.title, sheetName)
                }
                disabled={submissions.length === 0}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition disabled:opacity-40 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                一键导出汇总 Excel (.xlsx)
              </button>

              <button
                onClick={() =>
                  exportSummaryZipWithImages(fields, submissions, notice.title, sheetName)
                }
                disabled={submissions.length === 0}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-sm transition disabled:opacity-40 cursor-pointer"
              >
                <FolderArchive className="w-3.5 h-3.5" />
                打包下载（Excel + 全部图片 .zip）
              </button>
            </div>
          </div>

          {submissions.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-300 p-8 text-center">
              <FileSpreadsheet className="w-10 h-10 mb-2 opacity-50" />
              <div className="text-sm font-bold text-slate-600">还没有同学提交记录</div>
              <p className="text-xs mt-1">
                先去「同学在线填表」测试提交一条，这里就会立刻自动汇总成表格，支持一键导出发给老师！
              </p>
            </div>
          ) : (
            <div className="flex-1 overflow-auto rounded-xl border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100 text-slate-700 sticky top-0">
                  <tr>
                    <th className="p-2.5 border-b border-slate-200 font-bold whitespace-nowrap">#</th>
                    {fields
                      .filter((f) => f.type !== 'image')
                      .map((f) => (
                        <th
                          key={f.id}
                          className="p-2.5 border-b border-slate-200 font-bold whitespace-nowrap"
                        >
                          {f.label}
                        </th>
                      ))}
                    <th className="p-2.5 border-b border-slate-200 font-bold whitespace-nowrap">
                      上传图片
                    </th>
                    <th className="p-2.5 border-b border-slate-200 font-bold whitespace-nowrap">
                      操作
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {submissions.map((sub, idx) => {
                    const allImgs = Object.values(sub.images).flat();
                    return (
                      <tr key={sub.id} className="hover:bg-slate-50">
                        <td className="p-2.5 text-slate-500 font-mono">{idx + 1}</td>
                        {fields
                          .filter((f) => f.type !== 'image')
                          .map((f) => (
                            <td
                              key={f.id}
                              className="p-2.5 text-slate-800 max-w-[180px] truncate"
                              title={sub.values[f.id] || ''}
                            >
                              {sub.values[f.id] || '-'}
                            </td>
                          ))}
                        <td className="p-2.5">
                          {allImgs.length > 0 ? (
                            <div className="flex items-center gap-1">
                              {allImgs.slice(0, 3).map((im, i) => (
                                <img
                                  key={i}
                                  src={im.dataUrl}
                                  alt={im.name}
                                  className="w-8 h-8 rounded object-cover border border-slate-200"
                                />
                              ))}
                              {allImgs.length > 3 && (
                                <span className="text-[10px] text-slate-500">
                                  +{allImgs.length - 3}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">无</span>
                          )}
                        </td>
                        <td className="p-2.5">
                          <button
                            onClick={() => handleDeleteSubmission(sub.id)}
                            className="text-rose-500 hover:text-rose-700 cursor-pointer"
                            title="删除该条记录"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 子视图 3：自定义字段（加收图片、个人信息、下拉单选等） */}
      {subMode === 'design' && (
        <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
          <div className="text-xs text-slate-600 bg-amber-50 border border-amber-200 rounded-xl p-3">
            💡 你可以直接点右上角<b>「导入老师原表 (.xls/.xlsx)」</b>自动识别表头，也可以在下方自由增删收集项（如：增加「身份证/联系方式」或「证明图片上传」）。
          </div>

          {fields.map((f, idx) => (
            <div
              key={f.id}
              className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-2 text-xs"
            >
              <span className="text-slate-400 font-mono w-5">{idx + 1}.</span>
              <input
                value={f.label}
                onChange={(e) =>
                  setFields((prev) =>
                    prev.map((item) =>
                      item.id === f.id ? { ...item, label: e.target.value } : item
                    )
                  )
                }
                className="flex-1 min-w-[120px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold"
                placeholder="字段名"
              />
              <select
                value={f.type}
                onChange={(e) =>
                  setFields((prev) =>
                    prev.map((item) =>
                      item.id === f.id
                        ? { ...item, type: e.target.value as FormFieldType }
                        : item
                    )
                  )
                }
                className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white"
              >
                <option value="text">普通文本</option>
                <option value="semicolon_list">多人英文分号 ;</option>
                <option value="select">下拉单选</option>
                <option value="phone">手机号/个人信息</option>
                <option value="date">日期选择</option>
                <option value="image">📷 收图片/照片</option>
              </select>
              <label className="flex items-center gap-1 text-[11px] text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={f.required}
                  onChange={(e) =>
                    setFields((prev) =>
                      prev.map((item) =>
                        item.id === f.id ? { ...item, required: e.target.checked } : item
                      )
                    )
                  }
                />
                必填
              </label>
              <button
                onClick={() => setFields((prev) => prev.filter((item) => item.id !== f.id))}
                className="text-rose-500 hover:text-rose-700 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              onClick={() =>
                setFields((prev) => [
                  ...prev,
                  {
                    id: `custom_${Date.now()}`,
                    label: '新文本字段',
                    type: 'text',
                    required: false,
                    placeholder: '请输入...',
                  },
                ])
              }
              className="flex-1 py-2 rounded-xl border border-dashed border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> 添加文本/个人信息项
            </button>
            <button
              onClick={() =>
                setFields((prev) => [
                  ...prev,
                  {
                    id: `img_${Date.now()}`,
                    label: '证明图片/照片收集',
                    type: 'image',
                    required: false,
                    helperText: '支持多图上传，打包导出时自动按姓名重命名',
                  },
                ])
              }
              className="flex-1 py-2 rounded-xl border border-dashed border-blue-300 text-blue-700 hover:bg-blue-50 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5" /> 添加「收图片」上传项
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
