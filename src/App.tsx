import { useState, useEffect, useRef } from 'react';
import { Message, Attachment, Settings } from '@/types';
import { useGemini } from '@/hooks/useGemini';
import { useIncognito } from '@/hooks/useIncognito';
import { ChatHeader } from '@/components/ChatHeader';
import { ChatInput } from '@/components/ChatInput';
import { MessageBubble } from '@/components/MessageBubble';
import { SettingsModal } from '@/components/SettingsModal';
import { WelcomeScreen } from '@/components/WelcomeScreen';
import { IncognitoOverlay } from '@/components/IncognitoOverlay';

const STORAGE_KEY = 'ai-chat-settings';
const MESSAGES_KEY = 'ai-chat-messages';

// Get API key from env or localStorage
const getInitialApiKey = (): string => {
  const envKey = import.meta.env.VITE_GEMINI_API_KEY;
  if (envKey && envKey !== 'your_gemini_api_key_here') {
    return envKey;
  }
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const settings = JSON.parse(stored);
      return settings.apiKey || '';
    }
  } catch (e) {
    console.error('Failed to load settings:', e);
  }
  return '';
};

export function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [settings, setSettings] = useState<Settings>({
    apiKey: getInitialApiKey(),
    incognitoMode: false
  });
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const { sendMessage, isLoading, error } = useGemini(settings.apiKey);
  const { isHidden, toggleVisibility } = useIncognito(settings.incognitoMode);

  // Load settings from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const savedSettings = JSON.parse(stored);
        setSettings(prev => ({
          ...prev,
          ...savedSettings,
          apiKey: getInitialApiKey() // Prioritize env key
        }));
      }
    } catch (e) {
      console.error('Failed to load settings:', e);
    }
  }, []);

  // Load messages from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem(MESSAGES_KEY);
      if (stored) {
        const savedMessages = JSON.parse(stored);
        setMessages(savedMessages.map((m: any) => ({
          ...m,
          timestamp: new Date(m.timestamp)
        })));
      }
    } catch (e) {
      console.error('Failed to load messages:', e);
    }
  }, []);

  // Save settings to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch (e) {
      console.error('Failed to save settings:', e);
    }
  }, [settings]);

  // Save messages to localStorage (only if not in incognito)
  useEffect(() => {
    if (!settings.incognitoMode) {
      try {
        localStorage.setItem(MESSAGES_KEY, JSON.stringify(messages));
      } catch (e) {
        console.error('Failed to save messages:', e);
      }
    }
  }, [messages, settings.incognitoMode]);

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSendMessage = async (content: string, attachments?: Attachment[]) => {
    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content,
      timestamp: new Date(),
      attachments
    };

    setMessages(prev => [...prev, userMessage]);

    try {
      const response = await sendMessage(messages, content, attachments);
      
      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: response,
        timestamp: new Date()
      };

      setMessages(prev => [...prev, assistantMessage]);
    } catch (err) {
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: `Error: ${err instanceof Error ? err.message : 'Failed to get response'}`,
        timestamp: new Date()
      };
      setMessages(prev => [...prev, errorMessage]);
    }
  };

  const handleSaveSettings = (newSettings: Settings) => {
    setSettings(newSettings);
  };

  const handleClearChat = () => {
    setMessages([]);
    localStorage.removeItem(MESSAGES_KEY);
  };

  const hasApiKey = !!settings.apiKey;

  return (
    <div className="flex flex-col h-screen bg-gray-950 text-white">
      <IncognitoOverlay isHidden={isHidden} onToggle={toggleVisibility} />
      
      <ChatHeader
        onOpenSettings={() => setIsSettingsOpen(true)}
        incognitoMode={settings.incognitoMode}
        isHidden={isHidden}
        onClearChat={handleClearChat}
      />

      {messages.length === 0 ? (
        <WelcomeScreen hasApiKey={hasApiKey} onOpenSettings={() => setIsSettingsOpen(true)} />
      ) : (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((message) => (
            <MessageBubble key={message.id} message={message} />
          ))}
          
          {isLoading && (
            <div className="flex gap-3">
              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-sm font-medium text-white flex-shrink-0">
                AI
              </div>
              <div className="px-4 py-3 bg-gray-800 rounded-2xl rounded-bl-md">
                <div className="flex gap-1">
                  <span className="w-2 h-2 bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-2 h-2 bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-2 h-2 bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="p-4 bg-red-500/20 border border-red-500/50 rounded-xl text-red-300 text-sm">
              {error}
            </div>
          )}
          
          <div ref={messagesEndRef} />
        </div>
      )}

      <ChatInput
        onSend={handleSendMessage}
        isLoading={isLoading}
        disabled={!hasApiKey}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onSave={handleSaveSettings}
      />
    </div>
  );
}
