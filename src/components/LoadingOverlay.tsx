interface LoadingOverlayProps {
  progress: number;
  tipIndex: number;
}

const TIPS = [
  '壁 [Q]・床 [C]・階段 [V] を切り替えて、左クリックで瞬時に建築できます。',
  '目の前の建築物に照準を合わせて [G] を押すと、青い編集パネルが開きます。',
  '編集モード中に左クリック（またはドラッグ）でパネルを切り抜き、もう一度 [G] で確定します。',
  '右クリックを押すと、編集中の選択や既存の編集をいつでもリセットできます。',
];

export function LoadingOverlay({ progress, tipIndex }: LoadingOverlayProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));
  const statusLabel = clamped < 38 ? 'マッチング中...' : clamped < 88 ? 'クリエイティブ島を読み込み中...' : 'まもなく開始...';

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between p-8 sm:p-14"
      style={{
        backgroundColor: '#0c2340',
        backgroundImage:
          'linear-gradient(135deg, rgba(14, 116, 184, 0.35) 0%, rgba(12, 35, 64, 0.92) 55%, rgba(8, 22, 42, 0.98) 100%), linear-gradient(rgba(56, 189, 248, 0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(56, 189, 248, 0.08) 1px, transparent 1px)',
        backgroundSize: '100% 100%, 48px 48px, 48px 48px',
      }}
      role="status"
      aria-live="polite"
    >
      {/* Top Info */}
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm font-bold tracking-widest text-sky-300">クリエイティブ（ソロ）</p>
          <h2 className="mt-1 font-display text-3xl font-bold text-white sm:text-4xl">
            クリエイティブ建築アリーナ
          </h2>
        </div>
        <span className="font-mono-num text-3xl font-bold text-yellow-400 sm:text-4xl">
          {clamped}%
        </span>
      </div>

      {/* Bottom Progress Bar & Tip */}
      <div className="mx-auto w-full max-w-3xl">
        <div className="mb-4 rounded-sm border border-sky-400/25 bg-[#09182c] px-5 py-4">
          <p className="text-xs font-bold tracking-wider text-yellow-400">操作のヒント</p>
          <p className="mt-1 text-base font-medium text-sky-50">{TIPS[tipIndex % TIPS.length]}</p>
        </div>

        <div className="mb-2 flex items-center justify-between text-sm font-bold text-sky-100">
          <span>{statusLabel}</span>
          <span className="font-mono-num text-sky-200">{clamped} / 100</span>
        </div>

        <div className="h-4 w-full overflow-hidden rounded-sm bg-[#061222] ring-1 ring-sky-400/35">
          <div
            className="h-full bg-yellow-400 transition-transform duration-100 ease-out"
            style={{
              width: '100%',
              transformOrigin: 'left center',
              transform: `scaleX(${clamped / 100})`,
            }}
          />
        </div>
      </div>
    </div>
  );
}
