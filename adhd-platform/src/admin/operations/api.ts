import { supabase } from '@/lib/supabase';
import { invokeTeamInvite } from '@/lib/api';
import type {
  ActivityRecord,
  AuditRecord,
  AppSettings,
  ContactGroupRecord,
  ContactRecord,
  EmailDraftRecord,
  FollowUpTask,
  GeneratedDocumentRecord,
  GmailLabel,
  GmailSyncState,
  InternalNote,
  MailState,
  OperationalMessage,
  OperationalRegistration,
  OperationalThread,
  RegistrationMailStatus,
  TeamMemberRecord,
  WorkPriority,
} from './types';

type Row = Record<string, any>;

function db() {
  if (!supabase) throw new Error('Supabase 未設定');
  return supabase;
}

function assert(error: { message: string } | null, fallback: string) {
  if (error) throw new Error(error.message || fallback);
}

async function assertFunction(
  error: ({ message: string; context?: Response } & Record<string, unknown>) | null,
  fallback: string,
) {
  if (!error) return;
  let message = error.message || fallback;
  if (error.context instanceof Response) {
    try {
      const body = await error.context.clone().json() as { error?: string; message?: string };
      message = body.error || body.message || message;
    } catch {
      // Keep the SDK error when the response body is not JSON.
    }
  }
  throw new Error(message);
}

function htmlToPlainText(html: string) {
  return html
    .replace(/<(style|script|head)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p\s*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function cleanEmailBody(body: string, bodyHtml?: string) {
  const plain = body.trim();
  const looksLikeCss = /@media\b|!important|(?:font-size|line-height|padding|margin|display|width|height)\s*:[^;\n{}]+[;}]|\{[^{}]{0,180}:[^{}]{0,180}\}/i.test(plain);
  if ((!plain || looksLikeCss) && bodyHtml) {
    return htmlToPlainText(bodyHtml) || plain;
  }
  return plain;
}

function mapMessage(row: Row): OperationalMessage {
  return {
    id: row.id,
    threadId: row.thread_id,
    direction: row.direction,
    from: row.from_email,
    to: row.to_email,
    cc: row.cc_email ?? [],
    bcc: row.bcc_email ?? [],
    subject: row.subject ?? '',
    body: cleanEmailBody(row.body ?? '', row.body_html ?? undefined),
    bodyHtml: row.body_html ?? undefined,
    snippet: row.snippet ?? undefined,
    isRead: row.is_read,
    deliveryStatus: row.delivery_status ?? (row.direction === 'outbound' ? 'sent' : 'received'),
    sentAt: row.sent_at,
    attachments: (row.email_attachments ?? []).map((item: Row) => ({
      id: item.id,
      filename: item.filename,
      mimeType: item.mime_type,
      sizeBytes: Number(item.size_bytes ?? 0),
      storagePath: item.storage_path ?? undefined,
    })),
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 一筆報名的信件連動狀態（計畫第七節）。
 *
 * 一筆報名理論上只有一條 thread；真的有多條時取最近有往來的那條，避免舊 thread
 * 蓋掉現況。尚未寄過信的報名沒有 thread，回傳 undefined 讓呼叫端顯示「未寄信」。
 */
/**
 * 出席確認是**對方按下按鈕的決定**，不是往來狀態，所以由 attendance_confirmations 推導，
 * 不從 `mail_state` 讀。
 *
 * `mail_state` 是「這條信件串現在走到哪」，任何一封後續信件都會重設它——gmail-sync 同步到
 * 一封寄出的信就寫回 `waiting_reply`，於是工作台上「已確認出席」變回「還在等回覆」，
 * 接著就是一封多餘的催覆信寄給早就答應要來的人。確認本身沒有不見（token 的 action 與
 * responded_at 都還在），不見的只有畫面上那一格。
 *
 * 推導而非在同步端加例外：同步端的例外只擋得住今天想得到的那一個寫入者，推導則讓這個事實
 * 不存在於任何人可以覆寫的地方。與「逾期未回覆」同一個做法。
 */
function confirmedState(confirmations: Row[]): MailState | undefined {
  const responded = confirmations
    .filter((row) => row.responded_at)
    .sort((a, b) => String(b.responded_at).localeCompare(String(a.responded_at)))[0];
  if (!responded) return undefined;
  return responded.action === 'attend' ? 'attend_confirmed' : 'reschedule_requested';
}

export function mapMailStatus(threads: Row[], confirmations: Row[] = []): RegistrationMailStatus | undefined {
  const confirmed = confirmedState(confirmations);
  // 回覆了但信件串不在（例如串被併掉）——那個決定還是要看得到，不能退回「未寄信」。
  if (!threads.length) {
    return confirmed ? { threadId: '', auto: confirmed, effective: confirmed, overdueDays: 0 } : undefined;
  }
  const latest = [...threads].sort((a, b) =>
    String(b.last_outbound_at ?? b.last_inbound_at ?? '').localeCompare(
      String(a.last_outbound_at ?? a.last_inbound_at ?? ''),
    ),
  )[0];
  const stored = (latest.mail_state ?? 'not_sent') as MailState;
  const override = (latest.mail_state_override ?? undefined) as MailState | undefined;
  const followUpDueAt = latest.follow_up_due_at ?? undefined;
  const dueMs = followUpDueAt ? Date.parse(followUpDueAt) : NaN;
  // 「逾期未回覆」在讀取時推導，而不是存一個會過期的值：等待回覆的信一旦過了催覆期限就是逾期。
  // 這樣不需要排程去把狀態翻面，也不會出現「資料庫說等待回覆、畫面上其實早就逾期」的落差。
  const overdue = !confirmed && stored === 'waiting_reply' && !Number.isNaN(dueMs) && Date.now() > dueMs;
  // 確認結果勝過往來狀態；已經答應要來的人不該再被算成逾期未回覆。
  const auto = (confirmed ?? (overdue ? 'overdue' : stored)) as MailState;
  return {
    threadId: latest.id,
    auto,
    override,
    overrideReason: latest.mail_state_override_reason ?? undefined,
    effective: override ?? auto,
    lastOutboundAt: latest.last_outbound_at ?? undefined,
    lastInboundAt: latest.last_inbound_at ?? undefined,
    followUpDueAt,
    overdueDays: Number.isNaN(dueMs) ? 0 : Math.max(0, Math.floor((Date.now() - dueMs) / DAY_MS)),
  };
}

function mapRegistration(row: Row, projectName?: string, projectSlug?: string): OperationalRegistration {
  return {
    projectSlug,
    mailStatus: mapMailStatus(row.email_threads ?? [], row.attendance_confirmations ?? []),
    id: row.id,
    projectId: row.project_id,
    contactId: row.contact_id ?? undefined,
    sessionIds: row.session_ids ?? [],
    answers: row.answers ?? {},
    status: row.status,
    email: row.email,
    assignedTo: row.assigned_to ?? undefined,
    priority: row.priority ?? 'normal',
    nextActionAt: row.next_action_at ?? undefined,
    archivedAt: row.archived_at ?? undefined,
    reminderSentAt: row.reminder_sent_at ?? undefined,
    // 這一筆是否還佔著名額的**唯一可靠判準**。用狀態推是錯的：釋放與否看的是
    // capacity_released_at（admin_transition_registration 只對 rejected／cancelled／
    // withdrawn 釋放並蓋上時間戳），而狀態可能被人工改成任何值。
    capacityReleasedAt: row.capacity_released_at ?? undefined,
    counselorConfirmed: row.counselor_confirmed ?? undefined,
    finalSlotAt: row.final_slot_at ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? undefined,
    threadId: row.thread_id ?? undefined,
    hasUnreadReply: row.has_unread_reply ?? false,
    projectName,
    messages: (row.email_threads ?? [])
      .flatMap((thread: Row) => thread.email_messages ?? [])
      .map(mapMessage)
      .sort((a: OperationalMessage, b: OperationalMessage) => a.sentAt.localeCompare(b.sentAt)),
  };
}

export async function listContacts(): Promise<ContactRecord[]> {
  const [contactResult, projectResult] = await Promise.all([
    db().from('contacts').select(`
      *,
      registrations(
        *,
        email_threads(
          id, mail_state, mail_state_override, mail_state_override_reason,
          last_outbound_at, last_inbound_at, follow_up_due_at,
          email_messages(*, email_attachments(*))
        ),
        attendance_confirmations(action, responded_at)
      )
    `).is('archived_at', null).order('created_at', { ascending: false }),
    db().from('projects').select('id,name,slug'),
  ]);
  assert(contactResult.error, '讀取人員主檔失敗');
  assert(projectResult.error, '讀取專案失敗');
  const projectNames = new Map((projectResult.data ?? []).map((row: Row) => [row.id, row.name]));
  const projectSlugs = new Map((projectResult.data ?? []).map((row: Row) => [row.id, row.slug]));
  return (contactResult.data ?? []).map((row: Row) => ({
    id: row.id,
    displayName: row.display_name,
    primaryEmail: row.primary_email ?? undefined,
    phone: row.phone ?? undefined,
    status: row.status,
    tags: row.tags ?? [],
    isFavorite: row.is_favorite ?? false,
    noBulkEmail: row.no_bulk_email ?? false,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? undefined,
    registrations: (row.registrations ?? []).map((reg: Row) => mapRegistration(reg, projectNames.get(reg.project_id), projectSlugs.get(reg.project_id))),
  }));
}

export async function updateContact(id: string, patch: Partial<Pick<ContactRecord, 'displayName' | 'primaryEmail' | 'phone' | 'status' | 'tags' | 'isFavorite' | 'noBulkEmail'>>) {
  const payload: Row = {};
  if (patch.displayName !== undefined) payload.display_name = patch.displayName.trim();
  if (patch.primaryEmail !== undefined) payload.primary_email = patch.primaryEmail.trim().toLowerCase() || null;
  if (patch.phone !== undefined) payload.phone = patch.phone.trim() || null;
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.tags !== undefined) payload.tags = patch.tags;
  if (patch.isFavorite !== undefined) payload.is_favorite = patch.isFavorite;
  if (patch.noBulkEmail !== undefined) payload.no_bulk_email = patch.noBulkEmail;
  const { error } = await db().from('contacts').update(payload).eq('id', id);
  assert(error, '更新人員主檔失敗');
}

export async function createContact(input: { displayName: string; primaryEmail?: string; phone?: string; isFavorite?: boolean; tags?: string[] }) {
  const payload: Row = {
    display_name: input.displayName.trim(),
    primary_email: input.primaryEmail?.trim().toLowerCase() || null,
    phone: input.phone?.trim() || null,
    is_favorite: input.isFavorite ?? false,
    tags: input.tags ?? [],
  };
  const { data, error } = await db().from('contacts').insert(payload).select('id').single();
  assert(error, '新增聯絡人失敗');
  return (data?.id ?? '') as string;
}

export async function listContactGroups(): Promise<ContactGroupRecord[]> {
  const { data, error } = await db()
    .from('contact_groups')
    .select('*, contact_group_members(contact_id, source, added_at)')
    .order('is_system', { ascending: false })
    .order('name');
  assert(error, '讀取聯絡人類群失敗');
  return (data ?? []).map((row: Row) => ({
    id: row.id,
    key: row.key,
    name: row.name,
    description: row.description ?? undefined,
    projectId: row.project_id ?? undefined,
    autoRule: row.auto_rule ?? undefined,
    isSystem: row.is_system ?? false,
    members: (row.contact_group_members ?? []).map((member: Row) => ({
      contactId: member.contact_id,
      source: member.source,
      addedAt: member.added_at,
    })),
  }));
}

/** 手動加入／移出類群。自動歸群由 sync_registration_contact_group 負責，不走這裡。 */
/**
 * 建立自訂類群。
 *
 * `key` 是 not null unique，但那是給系統類群用的穩定識別字（`registrant_parent` 之類，
 * 自動歸群靠它找目標）。自訂類群沒有程式會去 by-key 查它，所以這裡產一個帶前綴的值，
 * 既保證不撞到系統類群，也讓之後有人翻資料庫時一眼看得出哪些是人建的。
 * `auto_rule: 'manual'`＝成員只由人增減，自動歸群不會碰它。
 */
export async function createContactGroup(input: { name: string; description?: string }) {
  const name = input.name.trim();
  if (!name) throw new Error('請填類群名稱。');
  const { data, error } = await db().from('contact_groups').insert({
    key: `custom_${crypto.randomUUID().slice(0, 8)}`,
    name,
    description: input.description?.trim() || null,
    auto_rule: 'manual',
    is_system: false,
  }).select('id').single();
  assert(error, '建立類群失敗');
  if (!data) throw new Error('建立類群失敗：資料庫沒有回傳新類群，通常是權限（RLS）擋下了寫入。');
  return data.id as string;
}

/**
 * 刪除自訂類群。系統類群由資料庫的 trigger 擋下——這裡的檢查只是為了給出好一點的訊息，
 * 真正的保護不在前端（前端擋得住按鈕，擋不住直接打 API）。
 */
export async function deleteContactGroup(groupId: string) {
  const { error, count } = await db().from('contact_groups').delete({ count: 'exact' }).eq('id', groupId);
  assert(error, '刪除類群失敗');
  // 與 deleteThreads 同一個道理：沒有錯誤不等於刪掉了東西，RLS 濾掉時只會回 0。
  if (count === 0) throw new Error('沒有刪除任何類群——資料庫接受了請求但沒有符合的列，通常是權限（RLS）把它濾掉了。');
}

/**
 * 範本審閱狀態。
 *
 * `adminSaveEmailTemplate` 只送 name／subject／body，刻意不碰這一欄——審閱是一個獨立的決定，
 * 不該因為有人改了一個錯字就跟著變。改動由 `trg_email_templates_audit` 記錄（019 起就涵蓋
 * review_status），所以這裡不必自己寫稽核。
 */
export async function setTemplateReviewStatus(templateId: string, status: 'draft' | 'approved') {
  const { error, count } = await db().from('email_templates').update({ review_status: status }, { count: 'exact' }).eq('id', templateId);
  assert(error, '更新審閱狀態失敗');
  if (count === 0) throw new Error('沒有更新任何範本——資料庫接受了請求但沒有符合的列，通常是權限（RLS）把它濾掉了。');
}

export async function setContactGroupMember(groupId: string, contactId: string, member: boolean) {
  const query = member
    ? db().from('contact_group_members').insert({ group_id: groupId, contact_id: contactId, source: 'manual' })
    : db().from('contact_group_members').delete().eq('group_id', groupId).eq('contact_id', contactId);
  const { error } = await query;
  assert(error, member ? '加入類群失敗' : '移出類群失敗');
}

/** 文件生成紀錄。Phase 6 的 AI 文件生成已上線，DocumentsPage 每生成一份就寫入一列（狀態 draft）。 */
export async function listGeneratedDocuments(): Promise<GeneratedDocumentRecord[]> {
  const { data, error } = await db()
    .from('generated_documents')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);
  assert(error, '讀取文件生成紀錄失敗');
  return (data ?? []).map((row: Row) => ({
    id: row.id,
    docType: row.doc_type,
    scope: row.scope,
    title: row.title,
    // `select('*')` 一直有把這兩欄撈回來，只是沒 map；少了它們，生成紀錄就只是一排看不到內容的標題。
    content: row.content ?? '',
    status: row.status,
    redacted: row.redacted,
    targetId: row.target_id ?? undefined,
    createdAt: row.created_at,
  }));
}

/** 寄信沙盒開關變動時通知後台頂端長條，不必整頁重新整理。 */
export const MAIL_SETTINGS_EVENT = 'ops:mail-settings-changed';

export async function getAppSettings(): Promise<AppSettings> {
  const { data, error } = await db().from('app_settings').select('*').maybeSingle();
  assert(error, '讀取設定失敗');
  return {
    followUpDays: data?.follow_up_days ?? 3,
    // 欄位可能還沒套用 migration；沒有就是「第三條收信規則未啟用」。
    syncLabelIds: Array.isArray(data?.sync_label_ids) ? (data!.sync_label_ids as string[]).map(String) : [],
    syncLabelId: data?.sync_label_id ?? undefined,
    syncSubjectKeywords: Array.isArray(data?.sync_subject_keywords) ? (data!.sync_subject_keywords as string[]).map(String) : [],
    syncSince: data?.sync_since ? String(data.sync_since).slice(0, 10) : undefined,
    updatedAt: data?.updated_at ?? undefined,
    mailSandboxAvailable: Boolean(data) && 'mail_sandbox' in data,
    mailSandbox: data?.mail_sandbox === true,
    sandboxRecipient: data?.sandbox_recipient ?? undefined,
  };
}

export async function updateAppSettings(patch: { followUpDays?: number; syncLabelIds?: string[]; syncSubjectKeywords?: string[]; syncSince?: string | null; mailSandbox?: boolean; sandboxRecipient?: string | null }) {
  const { error } = await db()
    .from('app_settings')
    .update({
      ...(patch.followUpDays === undefined ? {} : { follow_up_days: patch.followUpDays }),
      // 只寫新的清單欄位。舊的 sync_label_id 一律不動——它是「還沒重新勾選時的退路」，
      // 被這裡覆寫掉的話，那條退路就在使用者沒察覺的情況下消失了。
      ...(patch.syncLabelIds === undefined ? {} : { sync_label_ids: patch.syncLabelIds }),
      ...(patch.syncSubjectKeywords === undefined ? {} : { sync_subject_keywords: patch.syncSubjectKeywords }),
      ...(patch.syncSince === undefined ? {} : { sync_since: patch.syncSince || null }),
      ...(patch.mailSandbox === undefined ? {} : { mail_sandbox: patch.mailSandbox }),
      ...(patch.sandboxRecipient === undefined ? {} : { sandbox_recipient: patch.sandboxRecipient || null }),
      updated_at: new Date().toISOString(),
    })
    .eq('id', true);
  assert(error, '更新設定失敗');
  if (patch.mailSandbox !== undefined) window.dispatchEvent(new Event(MAIL_SETTINGS_EVENT));
}

/** 唯讀：列出信箱裡使用者自建的 Gmail 標籤，給設定頁的下拉用（存 id、顯示名稱）。 */
export async function listGmailLabels(): Promise<GmailLabel[]> {
  const { data, error } = await db().functions.invoke('gmail-labels', { body: {} });
  await assertFunction(error, '讀取 Gmail 標籤失敗');
  return (data as { labels?: GmailLabel[] }).labels ?? [];
}

export async function listNotes(target: { contactId?: string; registrationId?: string; caseId?: string }): Promise<InternalNote[]> {
  let query = db().from('internal_notes').select('*').is('archived_at', null).order('created_at', { ascending: false });
  if (target.contactId) query = query.eq('contact_id', target.contactId);
  if (target.registrationId) query = query.eq('registration_id', target.registrationId);
  if (target.caseId) query = query.eq('case_id', target.caseId);
  const { data, error } = await query;
  assert(error, '讀取內部註記失敗');
  return (data ?? []).map((row: Row) => ({
    id: row.id,
    contactId: row.contact_id ?? undefined,
    registrationId: row.registration_id ?? undefined,
    caseId: row.case_id ?? undefined,
    noteType: row.note_type,
    content: row.content,
    authorId: row.author_id ?? undefined,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? undefined,
    archivedAt: row.archived_at ?? undefined,
  }));
}

export async function saveNote(input: Pick<InternalNote, 'contactId' | 'registrationId' | 'caseId' | 'noteType' | 'content'> & { id?: string }) {
  const payload = {
    contact_id: input.contactId ?? null,
    registration_id: input.registrationId ?? null,
    case_id: input.caseId ?? null,
    note_type: input.noteType,
    content: input.content.trim(),
  };
  const query = input.id
    ? db().from('internal_notes').update(payload).eq('id', input.id)
    : db().from('internal_notes').insert(payload);
  const { error } = await query;
  assert(error, '儲存內部註記失敗');
}

export async function archiveNote(id: string) {
  const { error } = await db().from('internal_notes').update({ archived_at: new Date().toISOString() }).eq('id', id);
  assert(error, '封存註記失敗');
}

export async function listTasks(): Promise<FollowUpTask[]> {
  const { data, error } = await db().from('follow_up_tasks').select('*').neq('status', 'cancelled').order('due_at', { ascending: true, nullsFirst: false });
  assert(error, '讀取追蹤任務失敗');
  return (data ?? []).map(mapTask);
}

function mapTask(row: Row): FollowUpTask {
  return {
    id: row.id,
    projectId: row.project_id,
    contactId: row.contact_id ?? undefined,
    registrationId: row.registration_id ?? undefined,
    caseId: row.case_id ?? undefined,
    title: row.title,
    description: row.description ?? undefined,
    assignedTo: row.assigned_to ?? undefined,
    dueAt: row.due_at ?? undefined,
    priority: row.priority,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? undefined,
    completedAt: row.completed_at ?? undefined,
  };
}

export async function saveTask(input: {
  id?: string;
  projectId: string;
  contactId?: string;
  registrationId?: string;
  caseId?: string;
  title: string;
  description?: string;
  assignedTo?: string;
  dueAt?: string;
  priority: WorkPriority;
  status?: FollowUpTask['status'];
}) {
  const status = input.status ?? 'open';
  const payload = {
    project_id: input.projectId,
    contact_id: input.contactId ?? null,
    registration_id: input.registrationId ?? null,
    case_id: input.caseId ?? null,
    title: input.title.trim(),
    description: input.description?.trim() || null,
    assigned_to: input.assignedTo ?? null,
    due_at: input.dueAt || null,
    priority: input.priority,
    status,
    completed_at: status === 'done' ? new Date().toISOString() : null,
  };
  const query = input.id
    ? db().from('follow_up_tasks').update(payload).eq('id', input.id)
    : db().from('follow_up_tasks').insert(payload);
  const { error } = await query;
  assert(error, '儲存追蹤任務失敗');
}

export async function updateRegistrationAdministration(id: string, input: {
  /** `group` 型別欄位（例：多位孩子）的答案是物件陣列。 */
  answers?: Record<string, string | string[] | Record<string, string | string[]>[]>;
  assignedTo?: string | null;
  priority?: WorkPriority;
  nextActionAt?: string | null;
  /** 以下三欄：undefined＝不動，null＝清空（取消勾選／改回「—」）。 */
  reminderSentAt?: string | null;
  counselorConfirmed?: boolean | null;
  finalSlotAt?: string | null;
  /** 名冊比對用的信箱；呼叫端負責同時更新 answers.email。 */
  email?: string;
}) {
  const payload: Row = {};
  if (input.answers !== undefined) payload.answers = input.answers;
  if (input.assignedTo !== undefined) payload.assigned_to = input.assignedTo;
  if (input.priority !== undefined) payload.priority = input.priority;
  if (input.nextActionAt !== undefined) payload.next_action_at = input.nextActionAt;
  if (input.reminderSentAt !== undefined) payload.reminder_sent_at = input.reminderSentAt;
  if (input.counselorConfirmed !== undefined) payload.counselor_confirmed = input.counselorConfirmed;
  if (input.finalSlotAt !== undefined) payload.final_slot_at = input.finalSlotAt;
  if (input.email !== undefined) payload.email = input.email.trim().toLowerCase();
  const { error } = await db().from('registrations').update(payload).eq('id', id);
  assert(error, '更新報名行政資料失敗');
}

export async function reviewParentRegistration(input:{p_id:string;p_expected:string;p_slots:string[];p_status:string;p_slot:string|null}) {
  const { error } = await db().rpc('admin_review_parent',input);
  assert(error,'親職審核失敗');
}

export async function transitionRegistration(id: string, status: string) {
  const { error } = await db().rpc('admin_transition_registration', { p_registration_id: id, p_status: status });
  assert(error, '變更報名狀態失敗');
}

export async function moveRegistrationSessions(id: string, sessionIds: string[]) {
  const { error } = await db().rpc('admin_move_registration_sessions', { p_registration_id: id, p_session_ids: sessionIds });
  assert(error, '移轉報名場次失敗');
}

export async function createCaseFromRegistration(id: string, serviceType: 'single' | 'ongoing', summary: string) {
  const { error } = await db().rpc('admin_create_case_from_registration', {
    p_registration_id: id,
    p_service_type: serviceType,
    p_summary: summary,
    p_assigned_to: null,
  });
  assert(error, '由報名建立個案失敗');
}

export async function listInbox(): Promise<OperationalThread[]> {
  const { data, error } = await db().from('email_threads').select('*, email_messages(*, email_attachments(*))').order('last_message_at', { ascending: false, nullsFirst: false });
  assert(error, '讀取整合收件匣失敗');
  // 收件者欄要顯示回信真正會寄到的地方（報名的 email），不是對方這次用哪個信箱寫來。
  const registrationIds = [...new Set((data ?? []).flatMap((row: Row) => row.registration_id ? [row.registration_id as string] : []))];
  const emails = new Map<string, string>();
  for (let start = 0; start < registrationIds.length; start += 100) {
    const result = await db().from('registrations').select('id,email').in('id', registrationIds.slice(start, start + 100));
    assert(result.error, '讀取收件信箱失敗');
    for (const row of (result.data ?? []) as Row[]) emails.set(row.id, row.email);
  }
  return (data ?? []).map((row: Row) => ({
    id: row.id,
    registrationId: row.registration_id ?? undefined,
    contactId: row.contact_id ?? undefined,
    gmailThreadId: row.gmail_thread_id ?? undefined,
    subject: row.subject,
    counterpartEmail: row.counterpart_email,
    recipientEmail: emails.get(row.registration_id),
    hasUnread: row.has_unread,
    needsReply: row.needs_reply,
    status: row.status,
    lastMessageAt: row.last_message_at ?? undefined,
    messages: (row.email_messages ?? []).map(mapMessage).sort((a: OperationalMessage, b: OperationalMessage) => a.sentAt.localeCompare(b.sentAt)),
  }));
}

/** 個案台看得到的一條往來。唯讀——個案台不寄信、也不清未讀。 */
export interface CaseMailThread {
  /** 深連結要指回哪一筆報名（收件匣與報名詳情都吃 `?registration=`）。 */
  registrationId: string;
  threadId: string;
  mailState?: MailState;
  /** 有未讀進來的信。個案台只顯示，不清除；清除留給收件匣與報名抽屜。 */
  hasUnread: boolean;
  messages: OperationalMessage[];
}

/**
 * 個案台的信件往來：**目標式撈取**，只拿這一個人的。
 *
 * 刻意不走 `listContacts()`——那是「全部聯絡人 × 全部信件 × 全部附件」的重物件，
 * 為了看一個人的信而載入全站郵件是錯的。用 contact_id 而不是 registration_id：
 * 一個個案的人可能有多筆報名，他要看的是「這個人」的往來。
 * mapping 重用同檔的 `mapMessage`，不另寫一份。
 */
export async function listCaseMail(contactId: string): Promise<CaseMailThread[]> {
  const { data, error } = await db()
    .from('registrations')
    .select('id, email_threads(id, mail_state, email_messages(*, email_attachments(*)))')
    .eq('contact_id', contactId);
  assert(error, '讀取個案信件往來失敗');
  return (data ?? [])
    .flatMap((row: Row) => (row.email_threads ?? []).map((thread: Row) => {
      const messages = (thread.email_messages ?? []).map(mapMessage).sort((a: OperationalMessage, b: OperationalMessage) => a.sentAt.localeCompare(b.sentAt));
      return {
        registrationId: row.id,
        threadId: thread.id,
        mailState: (thread.mail_state ?? undefined) as MailState | undefined,
        hasUnread: messages.some((message: OperationalMessage) => message.direction === 'inbound' && !message.isRead),
        messages,
      };
    }))
    .filter((thread: CaseMailThread) => thread.messages.length)
    .sort((a: CaseMailThread, b: CaseMailThread) => String(b.messages.at(-1)?.sentAt ?? '').localeCompare(String(a.messages.at(-1)?.sentAt ?? '')));
}

export async function markThreadRead(id: string) {
  const [thread, messages] = await Promise.all([
    db().from('email_threads').update({ has_unread: false, needs_reply: false }).eq('id', id),
    db().from('email_messages').update({ is_read: true }).eq('thread_id', id).eq('direction', 'inbound'),
  ]);
  assert(thread.error, '更新對話串失敗');
  assert(messages.error, '更新信件已讀狀態失敗');
}

/**
 * 手動覆寫信件狀態（裁決 11：所有自動狀態都可人工覆寫，且修改要留歷程）。
 *
 * 覆寫值存在 `mail_state_override`，顯示時優先於自動判定；`mail_state` 本身不動，
 * 因為它記的是「最後真的發生了什麼」，把它改掉等於竄改事實。傳 null 就是收回覆寫、
 * 交還給自動判定。原因是必填——沒有原因的覆寫，三個月後沒有人知道當初為什麼要蓋掉。
 */
export async function setMailStateOverride(threadId: string, override: MailState | null, reason: string) {
  if (!threadId) throw new Error('這筆報名還沒有任何信件往來，沒有可覆寫的對象。');
  if (override && !reason.trim()) throw new Error('請填寫覆寫原因。');
  const { data: auth } = await db().auth.getUser();
  const now = new Date().toISOString();
  const { error } = await db().from('email_threads').update({
    mail_state_override: override,
    mail_state_override_reason: override ? reason.trim() : null,
    mail_state_override_by: override ? auth.user?.id ?? null : null,
    mail_state_override_at: override ? now : null,
  }).eq('id', threadId);
  assert(error, '覆寫信件狀態失敗');
}

/**
 * 標為已處理：紅點與待回覆一起收掉，否則清單看起來還是有事情要做。
 *
 * 一定要連 `mail_state` 一起寫。在此之前這裡只改 `status`／`has_unread`／`needs_reply`，
 * 而報名工作台上那顆紅色的「🔴 已回覆・待處理」讀的是 `mail_state`——於是按下這顆按鈕、
 * 甚至把整封信讀完，紅點都紋風不動。宣稱標記為已處理卻留著紅點，比沒有這顆按鈕更糟。
 *
 * 寫 `mail_state` 而不是 `mail_state_override`：這不是人推翻系統的判斷，而是一件系統
 * 觀察不到的事實——信被人處理掉了。寫成覆寫的話它會永遠黏住（gmail-sync 不清覆寫），
 * 日後對方真的再來信也不會再亮紅，等於把提醒關死。寫 `mail_state` 則會被下一封更新的信
 * 自然蓋掉（見 _shared/mailState.ts），該亮的時候還是會亮。
 */
export async function markThreadsHandled(ids: string[]) {
  if (!ids.length) return 0;
  const { error, count } = await db()
    .from('email_threads')
    .update({ status: 'closed', has_unread: false, needs_reply: false, mail_state: 'handled', updated_at: new Date().toISOString() }, { count: 'exact' })
    .in('id', ids);
  assert(error, '標記為已處理失敗');
  const { error: msgError } = await db().from('email_messages').update({ is_read: true }).in('thread_id', ids).eq('direction', 'inbound');
  assert(msgError, '更新信件已讀狀態失敗');
  return count ?? ids.length;
}

/**
 * 批次刪除信件串。
 *
 * 附件檔案必須先從儲存桶移除，順序不能反過來：物件的讀取權限是用路徑第一段的 thread id
 * 去問 can_access_thread，thread 一旦刪掉，那些檔案就同時變成讀不到也刪不掉的孤兒，
 * 而它們裡面裝的正是要清掉的個資。所以先刪檔、再刪列；檔案沒刪成就整批中止，
 * 不做「刪一半」——半刪的結果從畫面上完全看不出來。
 */
export async function deleteThreads(ids: string[]) {
  if (!ids.length) return { threads: 0, attachments: 0 };
  const { data: attachments, error: listError } = await db()
    .from('email_attachments')
    .select('storage_path, email_messages!inner(thread_id)')
    .in('email_messages.thread_id', ids)
    .not('storage_path', 'is', null);
  assert(listError, '讀取附件清單失敗');
  const paths = (attachments ?? []).map((row: Row) => row.storage_path).filter(Boolean);
  if (paths.length) {
    const { data: removed, error: removeError } = await db().storage.from('email-attachments').remove(paths);
    if (removeError) throw new Error(`附件檔案刪除失敗，整批已中止（沒有任何信件被刪除）：${removeError.message}`);
    if ((removed ?? []).length < paths.length) {
      throw new Error(`附件檔案只刪掉 ${(removed ?? []).length}／${paths.length} 個，整批已中止（沒有任何信件被刪除）。缺少 storage 的 delete 權限時會這樣。`);
    }
  }
  const { error, count } = await db().from('email_threads').delete({ count: 'exact' }).in('id', ids);
  assert(error, '刪除信件失敗');
  // 沒有錯誤不等於刪掉了東西：RLS 濾掉整批時 PostgREST 不報錯，只回 count 0。
  // 少了這道守門，畫面會平靜地印出「已刪除 0 個對話」，而使用者以為信已經清掉了。
  if (count === 0) {
    throw new Error('一封也沒有刪除——資料庫接受了請求但沒有任何一列符合，通常代表權限（RLS）把它們濾掉了。信件仍在。');
  }
  return { threads: count ?? ids.length, attachments: paths.length };
}

export async function saveDraft(input: Omit<EmailDraftRecord, 'id' | 'createdAt' | 'revision' | 'status'> & { id?: string }) {
  const payload = {
    registration_id: input.registrationId,
    thread_id: input.threadId ?? null,
    to_email: input.toEmail,
    cc_email: input.cc,
    bcc_email: input.bcc,
    subject: input.subject,
    body: input.body,
  };
  const query = input.id
    ? db().from('email_drafts').update(payload).eq('id', input.id).select().single()
    : db().from('email_drafts').insert(payload).select().single();
  const { data, error } = await query;
  assert(error, '儲存信件草稿失敗');
  return data?.id as string;
}

export async function listActivities(): Promise<ActivityRecord[]> {
  const [activityResult, projectResult] = await Promise.all([
    db().from('activities').select('*, sessions(id)').is('archived_at', null).order('starts_at', { ascending: false, nullsFirst: false }),
    db().from('projects').select('id,name'),
  ]);
  assert(activityResult.error, '讀取活動失敗');
  assert(projectResult.error, '讀取專案失敗');
  const projects = new Map((projectResult.data ?? []).map((row: Row) => [row.id, row.name]));
  return (activityResult.data ?? []).map((row: Row) => ({
    id: row.id,
    projectId: row.project_id,
    projectName: projects.get(row.project_id),
    name: row.name,
    status: row.status,
    publicSummary: row.public_summary ?? undefined,
    startsAt: row.starts_at ?? undefined,
    endsAt: row.ends_at ?? undefined,
    createdAt: row.created_at,
    sessionCount: row.sessions?.length ?? 0,
    coHost: row.cohost_info ?? undefined,
  }));
}

/** 五個鍵全空＝不是協辦活動，整包寫回 null，別在資料庫留一個空殼物件。 */
function coHostPayload(input?: ActivityRecord['coHost']) {
  if (!input) return null;
  const cleaned = {
    partner: input.partner?.trim() || '',
    myRole: input.myRole?.trim() || '',
    formUrl: input.formUrl?.trim() || '',
    infoUrl: input.infoUrl?.trim() || '',
    note: input.note?.trim() || '',
  };
  const filled = Object.fromEntries(Object.entries(cleaned).filter(([, v]) => v !== ''));
  return Object.keys(filled).length ? filled : null;
}

export async function saveActivity(input: Omit<ActivityRecord, 'id' | 'createdAt'> & { id?: string }) {
  // 對外連結只收 http/https：這一欄會被匿名前台 render 成 <a href>，
  // 不擋就等於把 javascript: 之類的 scheme 開給後台帳號（或誤貼）。
  for (const url of [input.coHost?.formUrl, input.coHost?.infoUrl]) {
    if (url?.trim() && !/^https?:\/\//i.test(url.trim())) {
      throw new Error('報名表單／活動頁網址必須以 http:// 或 https:// 開頭。');
    }
  }
  const payload = {
    project_id: input.projectId,
    name: input.name.trim(),
    status: input.status,
    public_summary: input.publicSummary?.trim() || null,
    starts_at: input.startsAt || null,
    ends_at: input.endsAt || null,
    cohost_info: coHostPayload(input.coHost),
  };
  const query = input.id
    ? db().from('activities').update(payload).eq('id', input.id)
    : db().from('activities').insert(payload);
  const { error } = await query;
  assert(error, '儲存活動失敗');
}

export async function listTeamMembers(): Promise<TeamMemberRecord[]> {
  const { data, error } = await db().from('project_members').select('*, projects(name), profiles(email,display_name)').order('created_at');
  assert(error, '讀取團隊成員失敗');
  return (data ?? []).map((row: Row) => ({
    id: row.id,
    projectId: row.project_id,
    projectName: row.projects?.name,
    userId: row.user_id,
    email: row.profiles?.email,
    displayName: row.profiles?.display_name,
    role: row.role,
    permissions: row.permissions ?? undefined,
    createdAt: row.created_at,
  }));
}

export async function inviteTeamMember(projectId: string, email: string, role: TeamMemberRecord['role']) {
  return invokeTeamInvite({ projectId, email: email.trim().toLowerCase(), role });
}

export async function listAuditRecords(): Promise<AuditRecord[]> {
  const { data, error } = await db().from('audit_log').select('*').order('created_at', { ascending: false }).limit(200);
  assert(error, '讀取稽核紀錄失敗');
  return (data ?? []).map((row: Row) => ({
    id: row.id,
    action: row.action,
    actorId: row.actor_id ?? undefined,
    targetType: row.target_type ?? undefined,
    targetId: row.target_id ?? undefined,
    result: row.result,
    detail: row.detail ?? undefined,
    createdAt: row.created_at,
  }));
}

export async function getGmailSyncState(): Promise<GmailSyncState | null> {
  const { data, error } = await db().from('gmail_sync_state').select('*').maybeSingle();
  assert(error, '讀取 Gmail 同步狀態失敗');
  return data ? {
    mailboxEmail: data.mailbox_email,
    historyId: data.history_id ?? undefined,
    watchExpiration: data.watch_expiration ?? undefined,
    lastFullSyncAt: data.last_full_sync_at ?? undefined,
    lastIncrementalSyncAt: data.last_incremental_sync_at ?? undefined,
    lastError: data.last_error ?? undefined,
    updatedAt: data.updated_at,
  } : null;
}

export async function createEmailAttachmentUrl(storagePath: string) {
  const { data, error } = await db().storage.from('email-attachments').createSignedUrl(storagePath, 300);
  assert(error, '建立附件下載連結失敗');
  if (!data?.signedUrl) throw new Error('附件下載連結不存在');
  return data.signedUrl;
}

/** 清空同步佇列。那是同步狀態、不是信件內容——清掉不會失去任何資料，但會寫稽核。 */
export async function clearGmailQueue() {
  const { data, error } = await db().functions.invoke('gmail-sync', { body: { clearQueue: true } });
  await assertFunction(error, '清空同步佇列失敗');
  return data as { ok: boolean; cleared: number };
}

/**
 * 匯入某個人的完整歷史往來。**不受起始日限制**——起始日管的是「系統自己去找什麼」，
 * 不是「使用者能拿什麼」。會寫稽核（誰、什麼時候、匯入了誰的）。
 */
export async function importGmailHistory(email: string) {
  const { data, error } = await db().functions.invoke('gmail-sync', { body: { importHistoryFor: email } });
  await assertFunction(error, '匯入歷史往來失敗');
  return data as { ok: boolean; importedFor: string; found: number; alreadyStored: number; queued: number; queueLength: number };
}

export async function triggerGmailSync(full = false, discoverOnly = false) {
  const { data, error } = await db().functions.invoke('gmail-sync', { body: { full, discoverOnly } });
  await assertFunction(error, '啟動 Gmail 同步失敗');
  return data as {
    ok: boolean; synced?: number; skipped?: number; failed?: number; remaining?: number; mailboxEmail?: string; syncLabelCount?: number;
    /** 只量體、不收信的模式回傳的數字。 */
    discoverOnly?: boolean; found?: number; candidates?: number; newMessages?: number; knownAddresses?: number;
  };
}
