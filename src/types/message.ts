export interface InboxMessage {
  id: string;
  sender_name: string;
  message: string;
  is_read: boolean;
  is_archived: boolean;
  created_at: string;
}

export interface AuthUser {
  id: string;
  email: string;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: AuthUser;
}

export type InboxFilter = 'all' | 'unread' | 'read' | 'archived';

export type CardThemeId = 'clean-white' | 'blue-focus' | 'slate-dark';
