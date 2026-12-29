export type UserRole = 'admin' | 'user';

export interface UserRecord {
  id: number;
  username: string;
  passwordHash: string;
  role: UserRole;
  disabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  loginCount: number;
}

export interface PublicUser {
  id: number;
  username: string;
  role: UserRole;
  disabled: boolean;
  createdAt: string | null;
  lastLoginAt: string | null;
  loginCount: number;
}

export interface Genre {
  id: string;
  name: string;
  icon: string;
  color: string; // 'slate' | 'blue' | 'emerald' | 'amber' | 'purple' | 'rose' | 'cyan'
  archived?: boolean;
  order: number;
}

export const ALL_GENRE_ID = 'all';

export const DEFAULT_GENRES: Genre[] = [
  { id: 'private', name: 'プライベート', icon: '🏠', color: 'slate', order: 0 },
  { id: 'work1', name: 'ワーク1', icon: '💼', color: 'blue', order: 1 },
  { id: 'work2', name: 'ワーク2', icon: '🛠️', color: 'emerald', order: 2 },
];

export interface MemoAttachment {
  name: string;
  kind: 'photo' | 'edited' | 'drawing';
  type: string;
}

export interface MemoTable {
  name: string;
  cells: string[][];
}

export interface AiResult {
  summary: string;
  bullets: string[];
  tags: string[];
  hazards: string[];
}

export interface FlowFailure {
  step: string;
  reason: string;
  at: string;
}

export interface FlowState {
  savedAt: string | null;
  discordOriginalAt: string | null;
  aiAt: string | null;
  discordAiAt: string | null;
  aiSkipped: string | null;
  failures: FlowFailure[];
}

export interface MemoRecord {
  id: number;
  ownerId: number | null;
  parentId: number | null;
  rootId: number | null;
  genreId: string;
  title: string;
  body: string;
  source: string;
  drawing: Record<string, unknown> | null;
  table: MemoTable | null;
  attachments: MemoAttachment[];
  aiResult: AiResult | null;
  state: FlowState;
  discordThreadId: string | null;
  discordMessageId: string | null;
  createdAt: string;
  updatedAt: string;
  tags?: string[];
}

export interface MemoTreeNode extends MemoRecord {
  depth: number;
  branchIndex: number; // 0-based index among siblings
  siblingCount: number;
  pathIds: number[]; // [rootId, ..., selfId]
  descendantCount: number;
  children: MemoTreeNode[];
}

export type DiscordChannelMode = 'auto' | 'forum' | 'text';

export interface BrowserSettings {
  aiProvider: 'gemini' | 'openai' | 'claude';
  aiApiKey: string;
  discordWebhookUrl: string;
  discordChannelMode: DiscordChannelMode;
  discordBotToken: string;
  discordAutoThread: boolean;
  sendPhotoToAi: boolean;
  attachJson: boolean;
  defaultEnableAi: boolean;
  defaultEnableDiscord: boolean;
}
