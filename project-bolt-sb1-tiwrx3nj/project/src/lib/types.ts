export type ChatRole = 'user' | 'assistant' | 'system';

export interface Profile {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  role: string;
  created_at: string;
}

export interface Conversation {
  id: string;
  user_id: string;
  title: string;
  model: string | null;
  created_at: string;
  updated_at: string;
}

export interface ChatMessageRow {
  id: string;
  conversation_id: string;
  user_id: string;
  role: ChatRole;
  content: string;
  model: string | null;
  created_at: string;
}

export interface UserSettings {
  id: string;
  user_id: string;
  theme: string;
  preferred_model: string | null;
  language: string;
  created_at: string;
  updated_at: string;
}

export interface ModelOption {
  id: string;
  name: string;
  description: string;
  contextLength: number | null;
  promptPrice: number | null;
  completionPrice: number | null;
}

export interface UiMessage {
  id: string;
  role: ChatRole;
  content: string;
  model: string | null;
  createdAt: string;
  pending?: boolean;
  error?: string;
}
