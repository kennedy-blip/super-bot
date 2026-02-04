import { useState, useCallback } from 'react';
import { Message, Attachment } from '@/types';

// Available models - will try in order if one fails
const AVAILABLE_MODELS = [
  'gemini-1.5-flash-latest',
  'gemini-1.5-pro-latest',
];

const getApiUrl = (model: string) =>
  `https://generativelanguage.googleapis.com/v1/models/${model}:generateContent`;

export function useGemini(apiKey: string) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentModel, setCurrentModel] = useState(() =>
    localStorage.getItem('gemini_model') || 'gemini-1.5-flash-latest'
  );

  const formatMessagesForGemini = useCallback((messages: Message[]) => {
    return messages.map(msg => {
      const parts: any[] = [{ text: msg.content }];

      if (msg.attachments) {
        msg.attachments.forEach(att => {
          if (att.base64 && (att.type === 'image' || att.type === 'screen' || att.type === 'video')) {
            parts.unshift({
              inline_data: {
                mime_type: att.mimeType,
                data: att.base64.split(',')[1] || att.base64,
              },
            });
          }
        });
      }

      return {
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });
  }, []);

  const tryModelRequest = async (
    model: string,
    formattedMessages: any[],
    apiKeyToUse: string
  ): Promise<{ success: boolean; data?: any; error?: string }> => {
    try {
      const response = await fetch(`${getApiUrl(model)}?key=${apiKeyToUse}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contents: formattedMessages,
          generationConfig: {
            temperature: 0.9,
            topK: 40,
            topP: 0.95,
            maxOutputTokens: 8192,
          },
          safetySettings: [
            { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
            { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
            { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
            { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' },
          ],
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        return { success: false, error: errorData.error?.message || 'Request failed' };
      }

      const data = await response.json();
      return { success: true, data };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Network error' };
    }
  };

  const sendMessage = useCallback(
    async (messages: Message[], newMessage: string, attachments?: Attachment[]): Promise<string> => {
      if (!apiKey) {
        throw new Error('Please set your Gemini API key in settings');
      }

      setIsLoading(true);
      setError(null);

      try {
        const userMessage: Message = {
          id: Date.now().toString(),
          role: 'user',
          content: newMessage,
          timestamp: new Date(),
          attachments,
        };

        const allMessages = [...messages, userMessage];
        const formattedMessages = formatMessagesForGemini(allMessages);

        // Try the current model first, then fallback to others
        const modelsToTry = [currentModel, ...AVAILABLE_MODELS.filter(m => m !== currentModel)];

        let lastError = '';

        for (const model of modelsToTry) {
          console.log(`Trying model: ${model}`);
          const result = await tryModelRequest(model, formattedMessages, apiKey);

          if (result.success && result.data) {
            // Save successful model for next time
            if (model !== currentModel) {
              setCurrentModel(model);
              localStorage.setItem('gemini_model', model);
              console.log(`Switched to model: ${model}`);
            }

            const assistantMessage =
              result.data.candidates?.[0]?.content?.parts?.[0]?.text || 'No response generated';
            return assistantMessage;
          }

          lastError = result.error || 'Unknown error';
          console.log(`Model ${model} failed: ${lastError}`);

          // If it's a quota error, don't try other models (same quota applies)
          if (lastError.toLowerCase().includes('quota')) {
            throw new Error(lastError);
          }
        }

        throw new Error(lastError);
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'An error occurred';
        setError(errorMessage);
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [apiKey, formatMessagesForGemini, currentModel]
  );

  return { sendMessage, isLoading, error, currentModel, availableModels: AVAILABLE_MODELS };
}