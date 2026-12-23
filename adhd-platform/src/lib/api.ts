/**
 * 資料存取層。【CLAUDE】
 * Supabase 讀寫的唯一入口：snake_case（DB）↔ camelCase（contracts/types.ts）映射集中於此。
 * 所有函式在 supabase 未設定時擲出 API_NOT_READY，由呼叫端決定退回 mock/JSON。
 * 個資紀律：本檔不含任何真實資料；讀取受 RLS 保護。
 */
import { supabase } from './supabase';
import type {
  AvailabilityAnswer,
  AvailabilityPoll,
  CandidateSlot,
  CoHostInfo,
  EmailTemplate,
  EventFeedback,
  Recommendation,
  FormSchema,
  Instructor,
  Project,
  PublicActivity,
  Registration,
  RecommendationSubmission,
  SessionAttachment,
  SessionSlot,
} from '@contracts/types';

export class ApiError extends Error {
  constructor(
    message: string,
    /** 錯誤語意代碼：NOT_READY / SESSION_FULL / QUERY / INSERT */
    public code: 'NOT_READY' | 'SESSION_FULL' | 'QUERY' | 'INSERT' = 'QUERY',
  ) {
    super(message);
  }
}

function db() {
  if (!supabase) throw new ApiError('Supabase 未設定', 'NOT_READY');
  return supabase;
}

/* ============================== 映射 ============================== */

type Row = Record<string, unknown>;

function mapProject(r: Row): Project {
  return {
    id: r.id as string,
    name: r.name as string,
    type: r.type as Project['type'],
    slug: r.slug as string,
    description: (r.description as string) ?? undefined,
    isPublic: r.is_public as boolean,
    seatPolicy: (r.seat_policy as Project['seatPolicy']) ?? 'on_submit',
    createdAt: r.created_at as string,
  };
}

function mapSession(r: Row): SessionSlot {
  return {
    id: r.id as string,
    projectId: r.project_id as string,
    activityId: (r.activity_id as string) ?? undefined,
    title: r.title as string,
    startsAt: r.starts_at as string,
    endsAt: r.ends_at as string,
    capacity: r.capacity as number,
    bookedCount: r.booked_count as number,
    status: r.status as SessionSlot['status'],
    topic: (r.topic as string) || undefined,
    guest: (r.guest as string) || undefined,
    description: (r.description as string) || undefined,
    guestUrl: (r.guest_url as string) || undefined,
    // DB 端是 `jsonb not null default '[]'`，正常一定是陣列；用 Array.isArray 收尾是為了
    // 「migration 還沒套用」與「有人手動塞了物件」這兩種情況——前台會直接 .map()，
    // 拿到非陣列就是白畫面，而白畫面的成本遠高於這一行。
    attachments: Array.isArray(r.attachments) ? (r.attachments as SessionAttachment[]) : undefined,
    // 欄位還沒套用 migration 時退回 false＝「額滿就擋」。保守的那一邊：寧可少收一筆
    // 候補，也不要在資料庫還擋著的時候讓前台先喊「仍可送出候補申請」。
    allowWaitlist: (r.allow_waitlist as boolean) ?? false,
    registrationDeadline: (r.registration_deadline as string) ?? undefined,
    slotOptions: (r.slot_options as SessionSlot['slotOptions']) ?? undefined,
    meetUrl: (r.meet_url as string) ?? undefined,
    instructorIds: (r.instructor_ids as string[]) ?? [],
    calendarEventId: (r.calendar_event_id as string) ?? undefined,
  };
}

function mapTemplate(r: Row): EmailTemplate {
  return {
    id: r.id as string,
    projectId: (r.project_id as string) ?? undefined,
    name: r.name as string,
    subject: r.subject as string,
    body: r.body as string,
    reviewStatus: (r.review_status as EmailTemplate['reviewStatus']) ?? 'approved',
    // 欄位還沒套用 migration、或這一列還沒標類型，兩種情況都是 undefined，呼叫端會退回名稱判斷。
    letterKind: (r.letter_kind as EmailTemplate['letterKind']) ?? undefined,
    createdAt: r.created_at as string,
    updatedAt: (r.updated_at as string) ?? undefined,
  };
}

function mapSubmission(r: Row): RecommendationSubmission {
  return {
    id: r.id as string,
    type: r.type as RecommendationSubmission['type'],
    answers: (r.answers as RecommendationSubmission['answers']) ?? {},
    nickname: (r.nickname as string) ?? undefined,
    email: (r.email as string) ?? undefined,
    status: r.status as RecommendationSubmission['status'],
    relatedRecommendationId: (r.related_recommendation_id as string) ?? undefined,
    reviewNote: (r.review_note as string) ?? undefined,
    createdAt: r.created_at as string,
  };
}

function mapFeedback(r: Row): EventFeedback {
  return {
    id: r.id as string,
    eventName: (r.event_name as string) ?? undefined,
    name: r.name as string,
    email: (r.email as string) ?? undefined,
    message: r.message as string,
    createdAt: r.created_at as string,
  };
}

function mapRecommendation(r: Row): Recommendation {
  return {
    id: r.id as string,
    category: r.category as Recommendation['category'],
    audience: r.audience as Recommendation['audience'],
    region: r.region as Recommendation['region'],
    hospital: (r.hospital as string) ?? '',
    doctorOrName: (r.doctor_or_name as string) ?? '',
    urls: (r.urls as string[]) ?? [],
    experience: (r.experience as string) ?? '',
    recommender: (r.recommender as string) ?? undefined,
    verified: (r.verified as boolean) ?? false,
    verifiedNote: (r.verified_note as string) ?? undefined,
    updatedAt: (r.updated_at as string) ?? undefined,
  };
}

function mapAvailabilityPoll(r: Row): AvailabilityPoll {
  const replies = ((r.availability_replies as Row[] | undefined) ?? []).map((reply) => ({
    id: reply.id as string,
    pollId: reply.poll_id as string,
    slotId: reply.slot_id as string,
    instructorId: reply.instructor_id as string,
    answer: reply.answer as AvailabilityAnswer,
    repliedAt: (reply.replied_at as string) ?? undefined,
  }));
  return {
    id: r.id as string,
    projectId: r.project_id as string,
    candidateSlots: ((r.candidate_slots as CandidateSlot[]) ?? []).map((slot) => ({
      ...slot,
      capacity: Number(slot.capacity) || 1,
    })),
    instructorIds: (r.instructor_ids as string[]) ?? [],
    status: r.status as AvailabilityPoll['status'],
    replies,
    createdAt: r.created_at as string,
  };
}

/* ============================== 公開端 ============================== */

export async function getProjectBySlug(slug: string): Promise<Project | null> {
  const { data, error } = await db()
    .from('projects')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();
  if (error) throw new ApiError(error.message);
  return data ? mapProject(data) : null;
}

export async function getFormSchema(projectId: string): Promise<FormSchema | null> {
  const { data, error } = await db()
    .from('form_schemas')
    .select('project_id, fields, stages')
    .eq('project_id', projectId)
    .maybeSingle();
  if (error) throw new ApiError(error.message);
  return data
    ? { projectId: data.project_id, fields: data.fields as FormSchema['fields'], stages: (data.stages ?? undefined) as FormSchema['stages'] }
    : null;
}

/** 前台可見場次（開放＋額滿，未結束），依開始時間排序。
 *  優先讀 sessions_public view（僅安全欄位，無 meet_url/calendar_event_id）；
 *  view 尚未建立（migration 20260719000001 未跑）時退回 sessions 本表。 */
export async function getUpcomingSessions(
  projectId: string,
  options: {
    /** 一併取得尚未上架（`closed`）的場次，供前台顯示「即將開放」。報名頁請勿開啟。 */
    includeUnpublished?: boolean;
  } = {},
): Promise<SessionSlot[]> {
  const statuses = options.includeUnpublished ? ['open', 'full', 'closed'] : ['open', 'full'];
  const query = (table: string, columns: string) =>
    db()
      .from(table)
      .select(columns)
      .eq('project_id', projectId)
      .in('status', statuses)
      .gte('ends_at', new Date().toISOString())
      .order('starts_at', { ascending: true });

  const SAFE_COLUMNS = 'id, project_id, title, starts_at, ends_at, capacity, booked_count, status, topic, guest, description, guest_url, attachments, allow_waitlist, registration_deadline, slot_options, activity_id';
  let { data, error } = await query('sessions_public', SAFE_COLUMNS);
  if (error) {
    ({ data, error } = await query('sessions', SAFE_COLUMNS));
  }
  if (error) throw new ApiError(error.message);
  return ((data ?? []) as unknown as Row[]).map(mapSession);
}

/** 活動軌跡：已完成的公開場次，最新在前（裁決 6：過期內容永久留存、標示已結束）。
 *  只取 `done`——`cancelled`（含測試資料）與未上架場次一律不進公開軌跡。
 *  走 sessions_public，因此不含 meet_url，歷史 Meet 連結自然下架。 */
export async function getPastSessions(projectId: string): Promise<SessionSlot[]> {
  const SAFE_COLUMNS = 'id, project_id, title, starts_at, ends_at, capacity, booked_count, status, topic, guest, description, guest_url, attachments, allow_waitlist, registration_deadline, slot_options, activity_id';
  const { data, error } = await db()
    .from('sessions_public')
    .select(SAFE_COLUMNS)
    .eq('project_id', projectId)
    .eq('status', 'done')
    .order('starts_at', { ascending: false });
  if (error) throw new ApiError(error.message);
  return ((data ?? []) as unknown as Row[]).map(mapSession);
}

/**
 * 公開端的活動清單（協辦活動專欄用）。
 *
 * 走 `activities_public` view：`activities` 本表對 anon 沒有任何 policy，
 * view 以 owner 權限執行、靠 where 子句過濾（排除 draft／cancelled／已封存／
 * 非公開專案）。這裡刻意**不做 fallback 查本表**——查了也一定是 401，
 * 反而把「view 還沒建立」這個部署順序錯誤偽裝成「沒有活動」。
 */
export async function getPublicActivities(projectId: string): Promise<PublicActivity[]> {
  const { data, error } = await db()
    .from('activities_public')
    .select('id, project_id, name, status, public_summary, starts_at, ends_at, cohost_info')
    .eq('project_id', projectId)
    .order('starts_at', { ascending: true, nullsFirst: false });
  if (error) throw new ApiError(error.message);
  return ((data ?? []) as unknown as Row[]).map((r) => ({
    id: r.id as string,
    projectId: r.project_id as string,
    name: r.name as string,
    status: r.status as PublicActivity['status'],
    publicSummary: (r.public_summary as string) || undefined,
    startsAt: (r.starts_at as string) ?? undefined,
    endsAt: (r.ends_at as string) ?? undefined,
    coHost: (r.cohost_info as CoHostInfo) ?? undefined,
  }));
}

/** 公開就醫推薦。Supabase 未設定或讀取失敗時，由頁面保留版本化 JSON 後援。 */
export async function getPublicRecommendations(): Promise<Recommendation[]> {
  const { data, error } = await db()
    .from('recommendations')
    .select('*')
    .order('id', { ascending: true });
  if (error) throw new ApiError(error.message);
  return (data ?? []).map(mapRecommendation);
}

export interface SubmitRegistrationInput {  projectId: string;
  sessionIds: string[];
  answers: Registration['answers'];
  email: string;
}

/** 公開報名由 Edge Function 執行速率限制／可選 CAPTCHA，再由 DB 原子檢查名額。 */
export async function submitRegistration(input: SubmitRegistrationInput): Promise<void> {
  const { error } = await db().functions.invoke('submit-registration', { body: input });
  if (!error) return;
  let detail = error.message;
  const context = (error as { context?: Response }).context;
  if (context) {
    try { const payload = await context.json() as { error?: string }; detail = payload.error || detail; } catch { /* 保留原錯誤 */ }
  }
  if (detail.includes('SESSION_FULL_OR_CLOSED')) throw new ApiError('您選擇的場次剛剛額滿或已關閉，請重新選擇其他場次。', 'SESSION_FULL');
  if (detail.includes('DUPLICATE_REGISTRATION')) {
    const dates = detail.split('DUPLICATE_REGISTRATION:')[1] ?? '';
    throw new ApiError(`您先前已報名過這些場次（${dates}）。若想加報新場次，請只勾選尚未報名的場次再送出。`, 'INSERT');
  }
  if (detail.includes('RATE_LIMITED')) throw new ApiError('送出次數過多，請稍後再試或聯絡管理員。', 'INSERT');
  if (detail.includes('CAPTCHA')) throw new ApiError('安全驗證未完成，請重新整理後再試。', 'INSERT');
  // 沒對上任何一種「使用者看得懂的守門情況」＝非預期錯誤。
  // 這種時候把 DB 原文丟到報名頁上，對報名者沒有幫助，還會露出資料表與函式名稱；
  // 但原文對排查是必要的，所以留在 console，畫面上只給一句能行動的話。
  console.error('[submitRegistration] 未預期的錯誤：', detail);
  throw new ApiError('送出失敗，請稍後再試；若持續失敗請直接來信告訴我們。', 'INSERT');
}

export interface SubmitRecommendationInput {
  /** DB check 白名單：doctor/assessment/therapy/doctor_update/feature/correction/other */
  type: 'doctor' | 'assessment' | 'therapy' | 'doctor_update' | 'feature' | 'correction' | 'other';
  answers: Record<string, unknown>;
  nickname?: string;
  email?: string;
}

/** 公開投稿推薦資源。RLS 僅允許 status=pending 的 insert，anon 不可回讀。 */
export async function submitRecommendationSubmission(input: SubmitRecommendationInput): Promise<void> {
  const { error } = await db().from('recommendation_submissions').insert({
    type: input.type,
    answers: input.answers,
    nickname: input.nickname || null,
    email: input.email || null,
    status: 'pending',
  });
  if (error) throw new ApiError(error.message, 'INSERT');
}

export interface SubmitFeedbackInput {
  name: string;
  message: string;
  email?: string;
  eventName?: string;
}

/** 公開活動回饋。RLS 僅允許 insert（姓名／回饋非空），anon 不可回讀。 */
export async function submitFeedback(input: SubmitFeedbackInput): Promise<void> {
  const { error } = await db().from('event_feedback').insert({
    name: input.name.trim(),
    message: input.message.trim(),
    email: input.email?.trim() || null,
    event_name: input.eventName?.trim() || null,
  });
  if (error) throw new ApiError(error.message, 'INSERT');
}

/* ============================== 後台 ============================== */

export async function adminListProjects(): Promise<Project[]> {
  const { data, error } = await db().from('projects').select('*').order('created_at');
  if (error) throw new ApiError(error.message);
  return (data ?? []).map(mapProject);
}

/** 後台：依專案成員資料取得講師名單，不把 Email 暴露給畫面元件。 */
export async function adminListInstructors(projectId?: string): Promise<Instructor[]> {
  let membersQuery = db()
    .from('project_members')
    .select('user_id, role, project_id')
    .in('role', ['instructor_full', 'instructor_slot']);
  if (projectId) membersQuery = membersQuery.eq('project_id', projectId);
  const { data: members, error: memberError } = await membersQuery;
  if (memberError) throw new ApiError(memberError.message);

  const userIds = [...new Set((members ?? []).map((member) => member.user_id as string))];
  if (!userIds.length) return [];
  const { data: profiles, error: profileError } = await db()
    .from('profiles')
    .select('id, display_name, avatar_url')
    .in('id', userIds)
    .order('display_name');
  if (profileError) throw new ApiError(profileError.message);

  const roleByUser = new Map(
    (members ?? []).map((member) => [member.user_id as string, member.role as string]),
  );
  return (profiles ?? []).map((profile) => ({
    id: profile.id,
    name: profile.display_name,
    title: roleByUser.get(profile.id) === 'instructor_full' ? '講師' : '時段協作者',
    bio: '',
    avatarUrl: profile.avatar_url ?? undefined,
  }));
}

export async function adminListAvailabilityPolls(projectId: string): Promise<AvailabilityPoll[]> {
  const { data, error } = await db()
    .from('availability_polls')
    .select('*, availability_replies(*)')
    .eq('project_id', projectId)
    .order('created_at', { ascending: false });
  if (error) throw new ApiError(error.message);
  return (data ?? []).map(mapAvailabilityPoll);
}

export async function getAvailabilityPoll(pollId: string): Promise<AvailabilityPoll | null> {
  const { data, error } = await db()
    .from('availability_polls')
    .select('*, availability_replies(*)')
    .eq('id', pollId)
    .maybeSingle();
  if (error) throw new ApiError(error.message);
  return data ? mapAvailabilityPoll(data) : null;
}

export async function adminSaveAvailabilityPoll(input: {
  id?: string;
  projectId: string;
  candidateSlots: CandidateSlot[];
  instructorIds: string[];
}): Promise<AvailabilityPoll> {
  const payload = {
    project_id: input.projectId,
    candidate_slots: input.candidateSlots,
    instructor_ids: input.instructorIds,
    status: 'open' as const,
  };
  const query = input.id && !input.id.startsWith('draft-')
    ? db().from('availability_polls').update(payload).eq('id', input.id).select().single()
    : db().from('availability_polls').insert(payload).select().single();
  const { data, error } = await query;
  if (error) throw new ApiError(error.message, 'INSERT');
  return mapAvailabilityPoll(data);
}

export async function saveAvailabilityReply(input: {
  pollId: string;
  slotId: string;
  instructorId: string;
  answer: Exclude<AvailabilityAnswer, 'pending'>;
}): Promise<void> {
  const { error } = await db().from('availability_replies').upsert({
    poll_id: input.pollId,
    slot_id: input.slotId,
    instructor_id: input.instructorId,
    answer: input.answer,
    replied_at: new Date().toISOString(),
  }, { onConflict: 'poll_id,slot_id,instructor_id' });
  if (error) throw new ApiError(error.message, 'INSERT');
}

/** 確認候選時段並由 DB transaction 原子建立正式場次。 */
export async function adminConfirmAvailabilityPoll(
  pollId: string,
  slotId: string,
): Promise<SessionSlot> {
  const { data, error } = await db()
    .rpc('confirm_availability_poll', { p_poll_id: pollId, p_slot_id: slotId })
    .single();
  if (error) throw new ApiError(error.message, 'INSERT');
  return mapSession(data as Row);
}

export async function adminListSessions(): Promise<SessionSlot[]> {
  const { data, error } = await db()
    .from('sessions')
    .select('*')
    .order('starts_at', { ascending: true });
  if (error) throw new ApiError(error.message);
  return (data ?? []).map(mapSession);
}

/**
 * 場次列的欄位對映。獨立匯出是為了測得到——新增場次曾經整整壞了一段時間沒人發現，
 * 因為驗收只點過「改既有場次」，而這個 payload 只在新增時才會踩到（見下）。
 *
 * ⚠ `slot_options` 與 `instructor_ids` 在 DB 是 `not null default`。明確送 null **不會**
 * 讓預設值生效，只會踩 not-null constraint；欄位整個不送才會用預設。既有場次讀回來是
 * `[]` 所以更新一直正常，新場次沒有這兩個值，於是每一次新增都失敗。空陣列，不是 null。
 */
export function sessionRowFor(session: SessionSlot) {
  return {
    project_id: session.projectId,
    activity_id: session.activityId ?? null,
    title: session.title,
    starts_at: session.startsAt,
    ends_at: session.endsAt,
    capacity: session.capacity,
    status: session.status,
    // 未公布時前台顯示「神秘驚喜！」，所以空字串要存成 null 而不是 ''。
    topic: session.topic?.trim() || null,
    guest: session.guest?.trim() || null,
    description: session.description?.trim() || null,
    guest_url: session.guestUrl?.trim() || null,
    // ⚠ 與 slot_options／instructor_ids 同一條教訓：這一欄是 `not null default '[]'`，
    // 送 null 不會讓預設值生效，只會踩 not-null constraint。空陣列，不是 null。
    attachments: session.attachments ?? [],
    // 同上：`not null default false`，送 null 會踩 constraint。未設定＝false。
    allow_waitlist: session.allowWaitlist ?? false,
    registration_deadline: session.registrationDeadline ?? null,
    slot_options: session.slotOptions ?? [],
    meet_url: session.meetUrl ?? null,
    instructor_ids: session.instructorIds ?? [],
  };
}

/** 新增或更新場次（id 以 draft- 開頭視為新增）。回傳儲存後的列。 */
export async function adminSaveSession(session: SessionSlot): Promise<SessionSlot> {
  const payload = sessionRowFor(session);
  const isNew = session.id.startsWith('draft-');
  const query = isNew
    ? db().from('sessions').insert(payload).select().single()
    : db().from('sessions').update(payload).eq('id', session.id).select().single();
  const { data, error } = await query;
  if (error) throw new ApiError(error.message, 'INSERT');
  return mapSession(data);
}

/** 後台：儲存專案報名表定義（upsert；RLS 限 owner/admin_collab/系統擁有者）。 */
export async function adminSaveFormSchema(
  projectId: string,
  fields: FormSchema['fields'],
): Promise<FormSchema> {
  const { data, error } = await db()
    .from('form_schemas')
    .upsert({ project_id: projectId, fields }, { onConflict: 'project_id' })
    .select('project_id, fields')
    .single();
  if (error) throw new ApiError(error.message, 'INSERT');
  return { projectId: data.project_id, fields: data.fields as FormSchema['fields'] };
}

/** 後台：投稿佇列（RLS 限系統擁有者），最新在前。 */
export async function adminListSubmissions(): Promise<RecommendationSubmission[]> {
  const { data, error } = await db()
    .from('recommendation_submissions')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new ApiError(error.message);
  return (data ?? []).map(mapSubmission);
}

export interface ReviewSubmissionPatch {
  status?: RecommendationSubmission['status'];
  reviewNote?: string;
  relatedRecommendationId?: string | null;
}

/** 後台：審核投稿——更新狀態／核實備註／對應舊資料。回傳更新後的列。 */
export async function adminReviewSubmission(
  id: string,
  patch: ReviewSubmissionPatch,
): Promise<RecommendationSubmission> {
  const payload: Row = {};
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.reviewNote !== undefined) payload.review_note = patch.reviewNote || null;
  if (patch.relatedRecommendationId !== undefined) {
    payload.related_recommendation_id = patch.relatedRecommendationId;
  }
  const { data, error } = await db()
    .from('recommendation_submissions')
    .update(payload)
    .eq('id', id)
    .select()
    .single();
  if (error) throw new ApiError(error.message, 'INSERT');
  return mapSubmission(data);
}

export async function adminListFormSchemas(): Promise<Record<string, FormSchema>> {
  const { data, error } = await db().from('form_schemas').select('project_id, fields');
  if (error) throw new ApiError(error.message);
  const result: Record<string, FormSchema> = {};
  for (const row of data ?? []) {
    result[row.project_id] = {
      projectId: row.project_id,
      fields: row.fields as FormSchema['fields'],
    };
  }
  return result;
}

export async function adminListEmailTemplates(): Promise<EmailTemplate[]> {
  const { data, error } = await db().from('email_templates').select('*').order('created_at');
  if (error) throw new ApiError(error.message);
  return (data ?? []).map(mapTemplate);
}

/** 後台：新增或更新信件範本；全域範本仍由 RLS 限系統擁有者。 */
export async function adminSaveEmailTemplate(template: EmailTemplate): Promise<EmailTemplate> {
  const payload = {
    project_id: template.projectId ?? null,
    name: template.name.trim(),
    subject: template.subject,
    body: template.body,
    // letter_kind 以前沒被送出去，於是後台新建的範本永遠是 null，只能靠名稱猜——
    // 而「改期確認信」這個名字含「確認信」，會被猜成 confirm 而掛上出席確認按鈕，
    // 但那是一封只想跟對方商量新時間的信。編輯器現在選得了類型，這裡就要一起送。
    letter_kind: template.letterKind ?? null,
  };
  const isNew = template.id.startsWith('draft-');
  const query = isNew
    // 新建一律寫死草稿，與「草稿必經人審」的既有裁決一致（WP5 的十封種子也是 draft）。
    // 刻意不讀 template.reviewStatus：新建的範本沒有人審過，讓呼叫端能帶 'approved' 進來
    // 等於開了一條繞過人審的路；而編輯器本來就不會在新草稿上設這個欄位，值一樣是 draft。
    // 更新分支完全不碰 review_status——審閱是獨立決定，不該因為改個錯字就被翻掉
    // （那是 setTemplateReviewStatus 的職責，也是 check-admin-operations 既有的那條守門）。
    ? db().from('email_templates').insert({ ...payload, review_status: 'draft' }).select().single()
    : db().from('email_templates').update(payload).eq('id', template.id).select().single();
  const { data, error } = await query;
  if (error) throw new ApiError(error.message, 'INSERT');
  return mapTemplate(data);
}

export async function adminDeleteEmailTemplate(id: string): Promise<void> {
  const { error } = await db().from('email_templates').delete().eq('id', id);
  if (error) throw new ApiError(error.message, 'INSERT');
}

/** 審核上架推薦；系統擁有者 RLS 限制寫入。 */
export async function adminSaveRecommendation(recommendation: Recommendation): Promise<Recommendation> {
  const { data, error } = await db()
    .from('recommendations')
    .upsert({
      id: recommendation.id,
      category: recommendation.category,
      audience: recommendation.audience,
      region: recommendation.region,
      hospital: recommendation.hospital,
      doctor_or_name: recommendation.doctorOrName,
      urls: recommendation.urls,
      experience: recommendation.experience,
      recommender: recommendation.recommender ?? null,
      verified: recommendation.verified,
      verified_note: recommendation.verifiedNote ?? null,
      updated_at: recommendation.updatedAt ?? null,
    })
    .select()
    .single();
  if (error) throw new ApiError(error.message, 'INSERT');
  return mapRecommendation(data);
}

/** 後台：活動回饋清單（RLS 限系統擁有者），最新在前。 */export async function adminListFeedback(): Promise<EventFeedback[]> {
  const { data, error } = await db()
    .from('event_feedback')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new ApiError(error.message);
  return (data ?? []).map(mapFeedback);
}

/** 後台：刪除一筆活動回饋（RLS 限系統擁有者）。 */
export async function adminDeleteFeedback(id: string): Promise<void> {
  const { error } = await db().from('event_feedback').delete().eq('id', id);
  if (error) throw new ApiError(error.message, 'INSERT');
}

/* ============================== Edge Functions（K2） ============================== */

async function invokeFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().functions.invoke(name, { body });
  if (error) {
    // FunctionsHttpError：讀取函式回傳的錯誤訊息
    const context = (error as { context?: Response }).context;
    if (context) {
      try {
        const detail = (await context.json()) as { error?: string };
        if (detail.error) throw new ApiError(detail.error, 'QUERY');
      } catch (parseErr) {
        if (parseErr instanceof ApiError) throw parseErr;
      }
    }
    throw new ApiError(error.message ?? `呼叫 ${name} 失敗`, 'QUERY');
  }
  return data as T;
}

/**
 * 寄信專用。開關開著、函式卻沒回報「這是測試信」，代表線上還是不認得開關的舊函式，
 * 信已經寄給真正的收件人——這時絕不能顯示成功，要讓人立刻停手。
 */
async function invokeMailFunction<T extends { sandbox?: boolean }>(name: string, body: Record<string, unknown>, mailed: (result: T) => boolean = () => true): Promise<T> {
  const result = await invokeFunction<T>(name, body);
  if (!result.sandbox && mailed(result)) {
    const { data } = await db().from('app_settings').select('*').maybeSingle();
    if ((data as { mail_sandbox?: boolean } | null)?.mail_sandbox) {
      throw new ApiError('注意：寄信測試開著，但這封信已經寄給真正的收件人。寄信程式還沒更新，請先不要再寄。', 'QUERY');
    }
  }
  return result;
}

/** 寄出報名回覆信（Gmail Edge Function）。寄出即推進信件狀態機並勾起「已寄信提醒」。 */
export async function invokeSendEmail(input: {
  registrationId: string;
  subject: string;
  body: string;
  cc?: string[];
  bcc?: string[];
  threadId?: string;
  /** 畫面上顯示的收件信箱；和這筆報名現在的信箱不同時函式會拒寄。 */
  expectedTo: string;
  /** 信末是否附「確認出席／請假改期」按鈕；只有明確傳 true 才附。 */
  attachConfirmButtons?: boolean;
  /** 催覆信：寄出後狀態轉「已催覆」而非「等待回覆」。 */
  isFollowUp?: boolean;
}): Promise<{ ok: boolean; threadId?: string; mailState?: string; followUpDueAt?: string; sandbox?: boolean }> {
  return invokeMailFunction('send-email-v2', input);
}

/** 群發：同一封信寄給多個聯絡人，各自建立信件串。不附出席確認按鈕、不動報名狀態。 */
export async function invokeBulkEmail(input: {
  /** 確認畫面上列出的名單；有 registrationId 的寄到那筆報名的信箱。 */
  recipients: { contactId: string; registrationId?: string; email: string }[];
  subject: string;
  body: string;
  cc?: string[];
  bcc?: string[];
}): Promise<{ ok: boolean; sent: number; failed: { contactId: string; reason: string }[]; sandbox?: boolean; note?: string }> {
  return invokeMailFunction('send-email-v2', input);
}

/**
 * Phase 6：AI 文件生成（`generate-document`）。
 *
 * `preview: true` 不呼叫 Claude，只回傳「等一下會送出的那份字」——裁決 15 要求生成前先看到送出
 * 內容，而預覽與實際送出必須由同一段程式算出，否則審閱的與送出的可以無聲分岔。
 * 金鑰只在 Edge Function 內以 `Deno.env.get('ANTHROPIC_API_KEY')` 取用；前端拿不到也不需要。
 */
export async function invokeGenerateDocument(input: {
  docType: string;
  sessionId?: string;
  instruction?: string;
  preview?: boolean;
}): Promise<{ willSend?: string; redactedNames?: number; model?: string; document?: { id: string; title: string; content: string; status: string } }> {
  return invokeFunction('generate-document', input);
}

/** 為場次建立/更新 Google Calendar 事件與 Meet 連結。 */
export async function invokeCalendarUpsert(sessionId: string): Promise<{ ok: boolean; meetUrl?: string }> {
  return invokeFunction('calendar-upsert', { sessionId });
}

/** 邀請團隊成員。只有新帳號才會寄邀請信（invited），既有帳號只改角色、不需要舊函式偵測。 */
export async function invokeTeamInvite(input: { projectId: string; email: string; role: string }): Promise<{ ok: boolean; invited?: boolean; userId?: string; sandbox?: boolean }> {
  return invokeMailFunction<{ ok: boolean; invited?: boolean; userId?: string; sandbox?: boolean }>('team-invite', input, (result) => Boolean(result.invited));
}

/** 寄送講師時段邀請（Gmail Edge Function）。 */
export async function invokeSendInstructorInvite(pollId: string): Promise<{ ok: boolean; sent: number; sandbox?: boolean; note?: string }> {
  return invokeMailFunction('send-instructor-invite', { pollId });
}
