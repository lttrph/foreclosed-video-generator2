import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';

export const PipelineCodeView: React.FC = () => {
  const [files, setFiles] = useState<string[]>([]);
  const [selectedFile, setSelectedFile] = useState<string>('');
  const [content, setContent] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void (async () => {
      const res = await fetch('/api/pipeline/files');
      if (!res.ok) return;
      const data = (await res.json()) as { files: string[] };
      setFiles(data.files);
      if (data.files.length > 0) {
        setSelectedFile(data.files[0]);
      }
    })();
  }, []);

  useEffect(() => {
    if (!selectedFile) return;
    setLoading(true);
    void (async () => {
      try {
        const res = await fetch(
          `/api/pipeline/file?path=${encodeURIComponent(selectedFile)}`,
        );
        if (!res.ok) {
          setContent('// Unable to load file content.');
          return;
        }
        const data = (await res.json()) as { content: string };
        setContent(data.content);
      } finally {
        setLoading(false);
      }
    })();
  }, [selectedFile]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = selectedFile.split('/').pop() || 'file.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-4 border border-slate-200 bg-white rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            Automation Repository Files
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {files.length} files
          </span>
        </div>
        <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
          {files.map((filePath) => {
            const active = filePath === selectedFile;
            return (
              <button
                key={filePath}
                type="button"
                onClick={() => setSelectedFile(filePath)}
                className={`w-full px-4 py-2.5 flex items-center gap-2.5 text-left text-xs transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-50 text-emerald-950 font-medium'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <FileCode2
                  className={`w-3.5 h-3.5 shrink-0 ${
                    active ? 'text-emerald-700' : 'text-slate-400'
                  }`}
                />
                <span className="font-mono truncate">{filePath}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="lg:col-span-8 border border-slate-200 bg-slate-950 rounded-lg overflow-hidden text-slate-100">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-4 bg-slate-900">
          <span className="text-xs font-mono text-slate-200 truncate">
            {selectedFile || 'Select a file'}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              disabled={!content}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded transition-colors cursor-pointer disabled:opacity-50"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              disabled={!content}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </button>
          </div>
        </div>

        <pre className="p-4 text-[12px] leading-relaxed font-mono overflow-auto max-h-[620px] text-slate-200">
          {loading ? 'Loading file…' : content}
        </pre>
      </div>
    </div>
  );
};
