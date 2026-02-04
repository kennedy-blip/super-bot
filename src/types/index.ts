export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  attachments?: Attachment[];
}

export interface Attachment {
  id: string;
  type: 'image' | 'video' | 'file' | 'screen';
  name: string;
  url: string;
  mimeType: string;
  base64?: string;
}

export interface ChatState {
  messages: Message[];
  isLoading: boolean;
  error: string | null;
}

export interface Settings {
  apiKey: string;
  incognitoMode: boolean;
}
