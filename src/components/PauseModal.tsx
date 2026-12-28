import React, { useRef, useState } from 'react';

interface PauseModalProps {
  customModelName: string | null;
  onResume: () => void;
  onResetIsland: () => void;
  onReturnLobby: () => void;
  onUploadModel: (file: File) => Promise<void>;
}

export function PauseModal({
  customModelName,
  onResume,
  onResetIsland,
  onReturnLobby,
  onUploadModel,
}: PauseModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [modelStatus, setModelStatus] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setModelStatus('読み込み中...');
    try {
      await onUploadModel(file);
      setModelStatus(`${file.name} を適用しました`);
    } catch {
      setModelStatus('モデルの読み込みに失敗しました');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#061222]/72 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="一時停止メニュー"
    >
      <div className="w-full max-w-md rounded-sm border border-sky-400/35 bg-[#0c2038] p-7 text-white shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
        <p className="text-xs font-bold tracking-widest text-sky-300">クリエイティブ（ソロ）</p>
        <h2 className="mt-1 font-display text-3xl font-bold">一時停止</h2>

        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            onClick={onResume}
            className="w-full cursor-pointer rounded-sm bg-yellow-400 px-6 py-3.5 text-lg font-black text-[#0b1628] hover:bg-yellow-300"
          >
            練習を再開
          </button>

          <button
            type="button"
            onClick={onResetIsland}
            className="w-full cursor-pointer rounded-sm bg-[#16365c] px-6 py-3 text-sm font-bold text-white ring-1 ring-white/15 hover:bg-[#1d4677]"
          >
            島をリセット（初期配置に戻す）
          </button>

          <button
            type="button"
            onClick={onReturnLobby}
            className="w-full cursor-pointer rounded-sm bg-[#0f2947] px-6 py-3 text-sm font-bold text-sky-100 ring-1 ring-white/15 hover:bg-[#163861]"
          >
            ロビーへ戻る
          </button>
        </div>

        {/* Future-ready GLB/GLTF Character Model Loader */}
        <div className="mt-6 border-t border-white/10 pt-5">
          <p className="text-xs font-bold text-sky-200">カスタムキャラクター（.glb / .gltf）</p>
          <p className="mt-1 text-xs text-sky-100/75">
            外部3Dモデルを読み込むと自動で身長1.8m・接地Y=0・影・アニメーションを適用します。
          </p>
          <input
            ref={fileRef}
            type="file"
            accept=".glb,.gltf"
            className="hidden"
            onChange={handleFileChange}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="mt-3 w-full cursor-pointer rounded-sm border border-sky-400/40 bg-[#09182c] px-4 py-2 text-xs font-bold text-sky-200 hover:bg-[#102948]"
          >
            {customModelName ? `モデル変更（現在: ${customModelName}）` : 'GLB / GLTF ファイルを読み込む'}
          </button>
          {modelStatus && (
            <p className="mt-2 text-xs font-medium text-yellow-300">{modelStatus}</p>
          )}
        </div>
      </div>
    </div>
  );
}
