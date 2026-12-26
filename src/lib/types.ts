/** Contrat de l'API /api/v1, importé tel quel par l'application mobile. */
export type PresenceStatus = "online" | "busy" | "dnd" | "offline";
export interface Person { id: string; name: string; title: string | null; role: "OWNER" | "ADMIN" | "MANAGER" | "MEMBER"; email: string; presence: PresenceStatus }
export interface ConversationDto {
  id: string; kind: "CHANNEL" | "DM"; name: string; topic: string | null; visibility: "PUBLIC" | "PRIVATE"; joined: boolean;
  unread: number; mentions: number; memberIds: string[]; updatedAt: string; canManage: boolean;
}
export interface FileDto { id: string; name: string; size: number; image: boolean; audio: boolean }
export interface SharedFileDto extends FileDto { by: string; at: string; conversationId: string; where: string; folderId: string | null }
export interface FolderDto { id: string; name: string; canManage: boolean }
export interface DailyDto {
  id: string; conversationId: string; channel: string; days: number[]; dueTime: string; timezone: string; questions: string[]; active: boolean; canManage: boolean;
  /** Null si rien n'est prévu aujourd'hui. */
  today: { dueAt: string; answered: number; members: number; mine: boolean } | null;
}
export interface ActionDto { id: string; dailyId: string; channel: string; title: string; assigneeId: string; assignee: string; dueOn: string | null; status: "TODO" | "DOING" | "DONE"; canManage: boolean; canUpdate: boolean }
export interface DailyRunDto {
  id: string; channel: string; conversationId: string; day: string; isToday: boolean; planned: boolean; dueAt: string; canManage: boolean; canAnswer: boolean; questions: string[]; mine: { absent: boolean; answers: string[]; voices: (FileDto | null)[] } | null;
  responses: { memberId: string; name: string; absent: boolean; answers: string[]; voices: (FileDto | null)[]; at: string }[]; missing: string[]; members: { id: string; name: string }[]; history: string[]; actions: ActionDto[];
}
export interface SecurityDto { hasPassword: boolean; mfa: boolean; mfaAvailable: boolean; recoveryLeft: number; sessions: { id: string; current: boolean; mobile: boolean; agent: string | null; createdAt: string; lastSeenAt: string }[] }
export interface MessageDto {
  id: string; clientId: string; seq: number; rev: number; senderId: string; senderName: string; kind: "TEXT" | "CALL"; body: string;
  createdAt: string; edited: boolean; deleted: boolean; replyTo: { id: string; name: string; excerpt: string } | null;
  reactions: { emoji: string; by: string[] }[]; call: { code: string; live: boolean; audioOnly: boolean } | null; files: FileDto[];
}
export interface MessagePage { messages: MessageDto[]; rev: number; hasMore: boolean }
export interface MeetingDto {
  /** Fait partie d'une réunion répétée. */
  series: boolean;
  id: string; title: string; description: string | null; kind: "INSTANT" | "SCHEDULED" | "CALL"; state: "SCHEDULED" | "LIVE" | "ENDED" | "CANCELED";
  code: string; url: string; startAt: string; endedAt: string | null; durationMin: number; lobby: boolean; isHost: boolean; hostName: string;
  invitees: { id: string; name: string; response: "PENDING" | "ACCEPTED" | "DECLINED" | "TENTATIVE" }[]; myResponse: string | null;
}
export interface RoomInfo {
  title: string; org: string; hostName: string; state: MeetingDto["state"]; startAt: string; kind: MeetingDto["kind"]; audioOnly: boolean;
  me: { memberName: string | null; attendee: "WAITING" | "ADMITTED" | "DENIED" | "REMOVED" | null; isHost: boolean };
  meetingId: string | null; locked: boolean; lobby: boolean; endsAt: string | null; waiting: { id: string; name: string; guest: boolean }[]; mediaReady: boolean;
}
export type JoinResult = { state: "waiting" } | { state: "admitted"; url: string; token: string; attendeeId: string };
export interface MeDto {
  user: { id: string; name: string; email: string; emailVerified: boolean; locale: string }; membershipId: string; role: Person["role"]; title: string | null; presence: "AUTO" | "BUSY" | "DND";
  org: { id: string; name: string; plan: string; timezone: string; kudi: boolean }; orgs: { id: string; name: string }[]; unread: number; mentions: number; kudiUrl: string | null; filesEnabled: boolean; aiEnabled: boolean;
}
