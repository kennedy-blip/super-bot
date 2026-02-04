interface IncognitoOverlayProps {
  isHidden: boolean;
  onToggle: () => void;
}

export function IncognitoOverlay({ isHidden, onToggle }: IncognitoOverlayProps) {
  if (!isHidden) return null;

  return (
    <div
      onClick={onToggle}
      onTouchEnd={(e) => {
        // Prevent triggering the double-tap handler
        e.stopPropagation();
      }}
      className="fixed inset-0 z-40 bg-gray-900 flex flex-col items-center justify-center cursor-pointer select-none"
    >
      <div className="text-center p-8">
        <div className="w-24 h-24 mx-auto mb-6 rounded-full bg-gray-800 flex items-center justify-center">
          <svg className="w-12 h-12 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
          </svg>
        </div>
        <h2 className="text-xl font-semibold text-gray-400 mb-2">Content Hidden</h2>
        <p className="text-gray-600 text-sm mb-4">Double-tap to reveal</p>
        <div className="flex items-center justify-center gap-2 text-gray-700">
          <span className="w-2 h-2 bg-gray-700 rounded-full animate-pulse" />
          <span className="w-2 h-2 bg-gray-700 rounded-full animate-pulse" style={{ animationDelay: '0.2s' }} />
          <span className="w-2 h-2 bg-gray-700 rounded-full animate-pulse" style={{ animationDelay: '0.4s' }} />
        </div>
      </div>
    </div>
  );
}
