import { useState, useRef, useEffect } from 'react';
import { Attachment } from '@/types';
import { useSpeechRecognition } from '@/hooks/useSpeechRecognition';
import { useFileUpload } from '@/hooks/useFileUpload';
import { useScreenShare } from '@/hooks/useScreenShare';
import { AttachmentPreview } from './AttachmentPreview';
import { cn } from '@/utils/cn';

interface ChatInputProps {
  onSend: (message: string, attachments?: Attachment[]) => void;
  isLoading: boolean;
  disabled: boolean;
}

export function ChatInput({ onSend, isLoading, disabled }: ChatInputProps) {
  const [message, setMessage] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const { isListening, transcript, startListening, stopListening, resetTranscript, isSupported } = useSpeechRecognition();
  const { handleFileSelect } = useFileUpload();
  const { startScreenShare, isSharing } = useScreenShare();

  useEffect(() => {
    if (transcript) {
      setMessage(prev => prev + transcript);
      resetTranscript();
    }
  }, [transcript, resetTranscript]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 150) + 'px';
    }
  }, [message]);

  const handleSubmit = () => {
    if ((!message.trim() && attachments.length === 0) || isLoading || disabled) return;
    
    onSend(message.trim() || 'Please analyze these attachments', attachments);
    setMessage('');
    setAttachments([]);
    
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    const newAttachments = await handleFileSelect(files);
    setAttachments(prev => [...prev, ...newAttachments]);
    e.target.value = '';
  };

  const handleScreenCapture = async () => {
    const screenshot = await startScreenShare();
    if (screenshot) {
      setAttachments(prev => [...prev, screenshot]);
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments(prev => prev.filter(a => a.id !== id));
  };

  const toggleMic = () => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  };

  return (
    <div className="border-t border-gray-700 bg-gray-900/95 backdrop-blur-sm">
      <AttachmentPreview attachments={attachments} onRemove={removeAttachment} />
      
      <div className="p-4">
        <div className="flex items-end gap-2 bg-gray-800 rounded-2xl p-2">
          {/* Action Buttons */}
          <div className="flex gap-1 pb-1">
            {/* File Upload */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*,.pdf,.doc,.docx,.txt"
              multiple
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg transition-colors"
              title="Upload file"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
              </svg>
            </button>

            {/* Folder Upload */}
            <input
              ref={folderInputRef}
              type="file"
              multiple
              onChange={handleFileChange}
              className="hidden"
              {...{ webkitdirectory: '', directory: '' } as any}
            />
            <button
              onClick={() => folderInputRef.current?.click()}
              className="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg transition-colors"
              title="Upload folder"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
              </svg>
            </button>

            {/* Screen Share */}
            <button
              onClick={handleScreenCapture}
              disabled={isSharing}
              className={cn(
                "p-2 rounded-lg transition-colors",
                isSharing
                  ? "text-green-400 bg-green-500/20"
                  : "text-gray-400 hover:text-white hover:bg-gray-700"
              )}
              title="Capture screen"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            </button>

            {/* Microphone */}
            {isSupported && (
              <button
                onClick={toggleMic}
                className={cn(
                  "p-2 rounded-lg transition-colors",
                  isListening
                    ? "text-red-400 bg-red-500/20 animate-pulse"
                    : "text-gray-400 hover:text-white hover:bg-gray-700"
                )}
                title={isListening ? "Stop recording" : "Start voice input"}
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                </svg>
              </button>
            )}
          </div>

          {/* Text Input */}
          <textarea
            ref={textareaRef}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={disabled ? "Please set your API key in settings" : "Type a message..."}
            disabled={disabled}
            rows={1}
            className="flex-1 bg-transparent text-white placeholder-gray-500 resize-none outline-none py-2 px-2 max-h-36 disabled:opacity-50"
          />

          {/* Send Button */}
          <button
            onClick={handleSubmit}
            disabled={(!message.trim() && attachments.length === 0) || isLoading || disabled}
            className={cn(
              "p-2 rounded-lg transition-all mb-1",
              (!message.trim() && attachments.length === 0) || isLoading || disabled
                ? "text-gray-500 cursor-not-allowed"
                : "text-white bg-purple-600 hover:bg-purple-500"
            )}
          >
            {isLoading ? (
              <svg className="w-5 h-5 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
            ) : (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
              </svg>
            )}
          </button>
        </div>

        {isListening && (
          <div className="mt-2 flex items-center gap-2 text-sm text-red-400">
            <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
            Listening... Speak now
          </div>
        )}
      </div>
    </div>
  );
}
