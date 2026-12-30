export type ID = string;

export interface Profile {
  id: ID;
  email?: string | null;
  first_name: string;
  last_name: string;
  full_name: string;
  avatar_url?: string | null;
  birth_date?: string | null;
  phone?: string | null;
  relation?: string | null;
  bio?: string | null;
  status: 'active' | 'suspended';
  notification_preferences: Record<string, boolean>;
  privacy_settings: Record<string, boolean>;
  created_at: string;
  updated_at: string;
}

export interface Family {
  id: ID;
  name: string;
  owner_id: ID;
  created_at: string;
  updated_at: string;
}

export interface FamilyMember {
  id: ID;
  family_id: ID;
  user_id: ID;
  role: 'admin' | 'manager' | 'member' | 'child';
  status: 'active' | 'suspended';
  relation?: string | null;
  joined_at: string;
  last_active_at?: string | null;
  profile?: Profile;
}

export interface Presence {
  id: ID;
  family_id: ID;
  user_id: ID;
  physical_status: 'home' | 'away' | 'school' | 'university' | 'work' | 'church' | 'custom' | 'unknown';
  internet_status: 'online' | 'offline' | 'unknown';
  place_id?: ID | null;
  custom_place?: string | null;
  updated_at: string;
}

export interface LocationShare {
  id: ID;
  family_id: ID;
  user_id: ID;
  latitude: number;
  longitude: number;
  accuracy_m?: number | null;
  active: boolean;
  visible_to_all: boolean;
  shared_at: string;
  expires_at: string;
}

export interface Conversation {
  id: ID;
  family_id: ID;
  type: 'family' | 'private' | 'group';
  name?: string | null;
  created_by: ID;
  created_at: string;
  updated_at: string;
  last_message_at?: string | null;
}

export interface ConversationMember {
  id: ID;
  conversation_id: ID;
  user_id: ID;
  joined_at: string;
  last_read_at?: string | null;
}

export interface MessageAttachment {
  id: ID;
  message_id: ID;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  duration_seconds?: number | null;
}

export interface MessageReaction {
  id: ID;
  message_id: ID;
  user_id: ID;
  emoji: string;
  created_at: string;
}

export interface MessageReceipt {
  id: ID;
  message_id: ID;
  user_id: ID;
  received_at: string;
  read_at?: string | null;
}

export interface Message {
  id: ID;
  conversation_id: ID;
  sender_id: ID;
  body: string;
  message_type: 'text' | 'image' | 'video' | 'voice' | 'file' | 'location' | 'system';
  reply_to_id?: ID | null;
  created_at: string;
  edited_at?: string | null;
  deleted_at?: string | null;
  attachments?: MessageAttachment[];
  reactions?: MessageReaction[];
  receipts?: MessageReceipt[];
}

export interface FamilyEvent {
  id: ID;
  family_id: ID;
  title: string;
  description: string;
  event_type: 'event' | 'birthday' | 'meeting' | 'outing' | 'ceremony' | 'appointment';
  start_at: string;
  end_at?: string | null;
  location?: string | null;
  created_by: ID;
  created_at: string;
}

export interface Expense {
  id: ID;
  family_id: ID;
  created_by: ID;
  payer_id: ID;
  amount: number;
  currency: 'USD' | 'CDF';
  description: string;
  category: string;
  expense_date: string;
  receipt_path?: string | null;
  created_at: string;
}

export interface ShoppingItem {
  id: ID;
  list_id: ID;
  name: string;
  quantity: string;
  category: string;
  comment: string;
  is_checked: boolean;
  checked_by?: ID | null;
  created_by: ID;
  created_at: string;
}

export interface Task {
  id: ID;
  family_id: ID;
  title: string;
  description: string;
  due_date?: string | null;
  priority: 'low' | 'normal' | 'high';
  status: 'todo' | 'doing' | 'done';
  created_by: ID;
  created_at: string;
  updated_at: string;
}

export interface AppNotification {
  id: ID;
  family_id: ID;
  user_id: ID;
  type: string;
  title: string;
  body: string;
  link?: string | null;
  data: Record<string, unknown>;
  read_at?: string | null;
  created_at: string;
}

export interface EmergencyAlert {
  id: ID;
  family_id: ID;
  user_id: ID;
  status: 'active' | 'resolved' | 'cancelled';
  triggered_at: string;
  resolved_at?: string | null;
  resolution_note?: string | null;
}

export interface FamilyCall {
  id: ID;
  family_id: ID;
  caller_id: ID;
  callee_id: ID;
  kind: 'voice' | 'video';
  status: 'ringing' | 'active' | 'ended' | 'missed' | 'declined' | 'cancelled';
  created_at: string;
  started_at?: string | null;
  ended_at?: string | null;
}

export interface FamilyPost {
  id: ID;
  family_id: ID;
  author_id: ID;
  content: string;
  post_type: 'news' | 'photo' | 'announcement' | 'celebration' | 'event' | 'memory';
  media_path?: string | null;
  created_at: string;
}

export interface FamilyPlace {
  id: ID;
  family_id: ID;
  name: string;
  kind: 'home' | 'school' | 'university' | 'work' | 'church' | 'other';
  latitude?: number | null;
  longitude?: number | null;
  radius_meters: number;
  created_by: ID;
  created_at: string;
}
