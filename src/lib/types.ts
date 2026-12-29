import type { Minutes, Segment } from "../domain/minutes";
/** Contrat de l'API /api/v1, importé tel quel par l'application mobile. */
export type PresenceStatus = "online" | "busy" | "dnd" | "offline";
export interface Person { id: string; name: string; title: string | null; role: "OWNER" | "ADMIN" | "MANAGER" | "MEMBER"; email: string | null; /** Donné aux seules personnes qui gèrent les membres. */ phone: string | null; presence: PresenceStatus; /** Image à lire sur /pictures/{id}. */ photo: string | null }
export interface ConversationDto {
  id: string; kind: "CHANNEL" | "DM" | "GROUP"; name: string; /** Groupe : nom choisi, sinon null. */ customName: string | null; topic: string | null; visibility: "PUBLIC" | "PRIVATE"; joined: boolean;
  unread: number; mentions: number; memberIds: string[]; updatedAt: string; canManage: boolean; /** Peut y publier une annonce à confirmer. */ canAnnounce: boolean; teamId: string | null;
}
export interface TeamDto { id: string; name: string; description: string | null; mine: boolean; canManage: boolean; members: { id: string; name: string; lead: boolean }[] }
export interface FileDto { id: string; name: string; size: number; image: boolean; audio: boolean }
export interface SharedFileDto extends FileDto { by: string; at: string; conversationId: string; where: string; folderId: string | null }
export interface FolderDto { id: string; name: string; canManage: boolean }
export interface DailyDto {
  id: string; conversationId: string; channel: string; days: number[]; dueTime: string; timezone: string; questions: string[]; active: boolean; canManage: boolean;
  /** Null si rien n'est prévu aujourd'hui. */
  today: { dueAt: string; answered: number; members: number; mine: boolean } | null;
}
export interface ActionDto { id: string; dailyId: string | null; meetingId: string | null; /** « #canal » ou sujet de la réunion. */ channel: string; title: string; assigneeId: string; assignee: string; dueOn: string | null; status: "TODO" | "DOING" | "DONE"; canManage: boolean; canUpdate: boolean }
export interface DailyRunDto {
  id: string; channel: string; conversationId: string; day: string; isToday: boolean; planned: boolean; dueAt: string; canManage: boolean; canAnswer: boolean; questions: string[]; mine: { absent: boolean; answers: string[]; voices: (FileDto | null)[] } | null;
  responses: { memberId: string; name: string; absent: boolean; answers: string[]; voices: (FileDto | null)[]; at: string }[]; missing: string[]; members: { id: string; name: string }[]; history: string[]; actions: ActionDto[];
}
export interface SecurityDto { hasPassword: boolean; mfa: boolean; mfaAvailable: boolean; recoveryLeft: number; sessions: { id: string; current: boolean; mobile: boolean; agent: string | null; createdAt: string; lastSeenAt: string }[] }
export interface MessageDto {
  id: string; clientId: string; seq: number; rev: number; senderId: string; senderName: string; kind: "TEXT" | "CALL" | "POLL" | "ANNOUNCE" | "REPORT"; body: string;
  createdAt: string; edited: boolean; deleted: boolean; replyTo: { id: string; name: string; excerpt: string } | null;
  reactions: { emoji: string; by: string[] }[]; call: { code: string; live: boolean; audioOnly: boolean } | null; files: FileDto[];
  pinned: boolean; poll: PollDto | null; announce: AnnounceDto | null; report: ReportInfoDto | null;
}
export interface ReportInfoDto { siteId: string; site: string; problem: boolean; at: string; position: { latitude: number; longitude: number; accuracy: number | null } | null }
export interface FieldReportDto { id: string; conversationId: string; where: string; senderId: string; sender: string; body: string; sentAt: string; files: FileDto[]; report: ReportInfoDto }
export interface SiteDto { id: string; name: string; conversationId: string; where: string; joined: boolean; archived: boolean; canManage: boolean }
/** `waiting` et `confirmed` sont null pour qui n'est ni l'auteur ni un responsable. */
export interface AnnounceDto { done: number; total: number; mine: boolean; confirmed: string[] | null; waiting: string[] | null }
export interface PendingAnnouncementDto { id: string; conversationId: string; where: string; sender: string; excerpt: string; voice: boolean; at: string }
/** `by` est null quand le sondage est anonyme. */
export interface PollDto { multiple: boolean; anonymous: boolean; closed: boolean; voters: number; mine: string[]; options: { id: string; label: string; votes: number; by: string[] | null }[] }
export interface ScheduledDto { id: string; body: string; sendAt: string; failed: boolean }
export interface MessagePage { messages: MessageDto[]; rev: number; hasMore: boolean }
export interface MeetingDto {
  /** Fait partie d'une réunion répétée. */
  series: boolean;
  /** Nombre d'enregistrements ; leur page est /reunions/{id}. */
  recordings: number;
  /** Nombre de messages écrits pendant la réunion. */
  messages: number;
  teamId: string | null;
  id: string; title: string; description: string | null; kind: "INSTANT" | "SCHEDULED" | "CALL"; state: "SCHEDULED" | "LIVE" | "ENDED" | "CANCELED";
  code: string; url: string; startAt: string; endedAt: string | null; durationMin: number; lobby: boolean; isHost: boolean; hostName: string;
  invitees: { id: string; name: string; response: "PENDING" | "ACCEPTED" | "DECLINED" | "TENTATIVE" }[]; myResponse: string | null;
}
export interface RecordingDto {
  id: string; at: string; state: "STARTING" | "RECORDING" | "PROCESSING" | "READY" | "EXPIRED" | "FAILED"; video: boolean; audio: boolean; videoFailed: boolean; size: number; durationMs: number | null; canManage: boolean;
  text: "NONE" | "RUNNING" | "DONE" | "FAILED"; progress: number | null; segments: Segment[]; minutesState: "NONE" | "RUNNING" | "DRAFT" | "APPROVED" | "REJECTED" | "FAILED"; minutes: Minutes | null; aiReady: boolean;
}
export interface ReportDto { id: string; title: string; startAt: string; keptDays: number; recordings: RecordingDto[]; actions: ActionDto[] }
export interface RoomInfo {
  title: string; org: string; hostName: string; state: MeetingDto["state"]; startAt: string; kind: MeetingDto["kind"]; audioOnly: boolean;
  me: { memberName: string | null; avatar: string | null; attendee: "WAITING" | "ADMITTED" | "DENIED" | "REMOVED" | null; isHost: boolean };
  meetingId: string | null; locked: boolean; lobby: boolean; endsAt: string | null; waiting: { id: string; name: string; guest: boolean }[]; mediaReady: boolean;
  /** Droits laissés aux participants par l'hôte, et personnes à qui il a donné la parole. */
  micsOpen: boolean; shareOpen: boolean; speakers: string[];
  /** `on` faux : annoncé, la capture va commencer. */
  recording: { on: boolean; video: boolean } | null; canRecord: boolean; canTranscribe: boolean;
  /** Photos des collègues présents, par participant ; jamais transmises aux invités externes. */
  photos: Record<string, string>;
}
export interface RoomMessage { id: string; name: string; text: string; at: string; own: boolean }
export type JoinResult = { state: "waiting" } | { state: "admitted"; url: string; token: string; attendeeId: string };
export interface MeDto {
  user: { id: string; name: string; email: string | null; emailVerified: boolean; phone: string | null; phoneVerified: boolean; locale: string; photo: string | null; avatar: string | null }; membershipId: string; role: Person["role"]; title: string | null; presence: "AUTO" | "BUSY" | "DND";
  org: { id: string; name: string; plan: string; timezone: string; kudi: boolean; logo: string | null }; orgs: { id: string; name: string }[]; unread: number; mentions: number; kudiUrl: string | null; smsEnabled: boolean; filesEnabled: boolean; aiEnabled: boolean; recordingEnabled: boolean; operator: boolean;
}
/** L'autre personne d'une discussion privée (soi-même dans ses propres notes). */
export const peerId = (c: ConversationDto, me: string) => (c.kind === "DM" ? c.memberIds.find((m) => m !== me) ?? me : undefined);
