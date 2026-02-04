import { Attachment } from '@/types';

interface AttachmentPreviewProps {
  attachments: Attachment[];
  onRemove: (id: string) => void;
}

export function AttachmentPreview({ attachments, onRemove }: AttachmentPreviewProps) {
  if (attachments.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2 p-3 bg-gray-800/50 rounded-t-xl border-b border-gray-700">
      {attachments.map((att) => (
        <div key={att.id} className="relative group">
          {att.type === 'image' || att.type === 'screen' ? (
            <img
              src={att.url}
              alt={att.name}
              className="w-16 h-16 rounded-lg object-cover border border-gray-600"
            />
          ) : att.type === 'video' ? (
            <div className="w-16 h-16 rounded-lg bg-gray-700 flex items-center justify-center border border-gray-600">
              <svg className="w-6 h-6 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
          ) : (
            <div className="w-16 h-16 rounded-lg bg-gray-700 flex items-center justify-center border border-gray-600">
              <svg className="w-6 h-6 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
          )}
          <button
            onClick={() => onRemove(att.id)}
            className="absolute -top-2 -right-2 w-5 h-5 bg-red-500 hover:bg-red-600 rounded-full flex items-center justify-center text-white transition-colors"
          >
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
          <span className="absolute bottom-0 left-0 right-0 bg-black/60 text-xs text-white text-center truncate rounded-b-lg px-1">
            {att.name.length > 8 ? att.name.slice(0, 8) + '...' : att.name}
          </span>
        </div>
      ))}
    </div>
  );
}
