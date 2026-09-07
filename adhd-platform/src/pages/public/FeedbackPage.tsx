/**
 * 公開活動回饋單 ＋ 服務導覽（綜合頁）。【CLAUDE】
 * 回饋單仍是主角：欄位、驗證、?event= 帶入、送出寫入 event_feedback 全部沿用不變。
 * 表單下方加「其他服務」導覽——走錯門的人（想找聚會卻進到表單）不必跳出站外。
 * 送出成功後改推四個入口——剛填完回饋是全站好感最高的時刻，成功頁不該是死路。
 * 版面與配色定稿自審閱稿樣板：OneDrive 00_進行中專案/ADHD專管系統/回饋頁綜合改版_審閱稿_2026-09-06/
 */
import { useState } from 'react';
import type { ComponentType, FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  CalendarDays,
  Compass,
  Heart,
  Mail,
  MapPin,
  MessageCircle,
  Mic,
  Users,
} from 'lucide-react';
import { TextInput, Textarea } from '@/components/ui';
import { submitFeedback } from '@/lib/api';
import { isSupabaseReady } from '@/lib/supabase';

const CONTACT_EMAIL = 'jin40225@gmail.com';

/** 圖示底色：同一組服務共用一色，讓三組在視覺上分得開。 */
const TONE = {
  meet: 'bg-accent-orange',
  talk: 'bg-accent-pink',
  read: 'bg-accent-blue',
  mail: 'bg-accent-teal',
} as const;

type ServiceLink = {
  to: string;
  label: string;
  desc: string;
  icon: ComponentType<{ className?: string }>;
  tone: keyof typeof TONE;
};

/**
 * 服務導覽。說明文字取自站內既有的 src/data/site-meta.json，不另編服務內容；
 * 一律連回現有頁面，不查場次資料（2026-09-06 使用者裁決）。
 */
const SERVICE_GROUPS: { title: string; note: string; items: ServiceLink[] }[] = [
  {
    title: '想參加活動',
    note: '2 項',
    items: [
      { to: '/peer-group', label: '互助聚會', desc: '查看聚會內容、參與方式與近期場次。', icon: Users, tone: 'meet' },
      { to: '/co-host', label: '協辦活動', desc: '與各單位合作的講座與座談；報名一律由主辦單位受理。', icon: CalendarDays, tone: 'meet' },
    ],
  },
  {
    title: '想找人談談',
    note: '3 條線',
    items: [
      { to: '/navigator', label: '心理師諮詢', desc: 'ADHD 心理師導航與諮詢服務。', icon: MessageCircle, tone: 'talk' },
      { to: '/parent', label: '家長諮詢', desc: '給家長的 ADHD 支持與諮詢。', icon: Heart, tone: 'talk' },
      { to: '/career', label: '職場諮詢', desc: '把職場與生活的卡關，拆成可以開始的結構化策略。', icon: Briefcase, tone: 'talk' },
    ],
  },
  {
    title: '想找資料',
    note: '4 項',
    items: [
      { to: '/guide', label: '新手指南', desc: '給成人 ADHD、家長與陪伴者的入門知識與資源。', icon: Compass, tone: 'read' },
      { to: '/articles', label: '入門文章', desc: '知識交流、社群、服務機構與常見名詞。', icon: BookOpen, tone: 'read' },
      { to: '/map', label: '就醫推薦', desc: '依地區與服務類型查找社群整理的就醫推薦。', icon: MapPin, tone: 'read' },
      { to: '/instructors', label: '講師概況', desc: 'ADHD 經驗分享與講師服務概況。', icon: Mic, tone: 'read' },
    ],
  },
];

/** 送出成功後推的四個入口，刻意只留四個，多了就沒人點。 */
const NEXT_STEPS: ServiceLink[] = [
  { to: '/peer-group', label: '下一場互助聚會', desc: '看看最近開放報名的場次。', icon: Users, tone: 'meet' },
  { to: '/map', label: '就醫推薦', desc: '依地區查找社群整理的就醫資訊。', icon: MapPin, tone: 'read' },
  { to: '/guide', label: '新手指南', desc: '剛接觸 ADHD？從這裡開始。', icon: Compass, tone: 'read' },
  { to: `mailto:${CONTACT_EMAIL}`, label: '來信打氣', desc: '想多說幾句、或想談合作，寫信給我們。', icon: Mail, tone: 'mail' },
];

const CARD_CLASS =
  'block bg-white border-2 border-brown rounded-2xl shadow-warm-sm p-3.5 no-underline ' +
  'transition-transform hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-warm hover:no-underline';

// 配合 max-w-4xl 容器（卡片內寬約 832px）：180px 才夠四張排滿一列，重現樣板在 1080px 下的視覺。
// auto-fit 會讓 2 項、3 項的組別各自撐滿整列，不必為每組寫不同欄數。
const GRID_CLASS = 'grid gap-2.5 grid-cols-[repeat(auto-fit,minmax(180px,1fr))]';

/** 單張服務卡。站內路徑走 react-router Link，mailto 維持原生 a（GitHub Pages 子路徑限制）。 */
function ServiceCard({ item }: { item: ServiceLink }) {
  const Icon = item.icon;
  const inner = (
    <>
      <span className="flex items-center gap-2 font-heading font-bold text-sm text-brown">
        <span
          className={`${TONE[item.tone]} flex h-[22px] w-[22px] flex-none items-center justify-center rounded-[7px] border border-brown`}
          aria-hidden="true"
        >
          <Icon className="h-3.5 w-3.5 text-brown" />
        </span>
        {item.label}
      </span>
      <span className="mt-1 block text-xs leading-relaxed text-brown/70">{item.desc}</span>
    </>
  );

  if (item.to.startsWith('mailto:')) {
    return (
      <a className={CARD_CLASS} href={item.to}>
        {inner}
      </a>
    );
  }
  return (
    <Link className={CARD_CLASS} to={item.to}>
      {inner}
    </Link>
  );
}

export default function FeedbackPage() {
  // 可用 ?event=活動名稱 預先帶入活動名稱（宣傳連結／LINE 選單可各活動客製）
  const [params] = useSearchParams();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [eventName, setEventName] = useState(params.get('event') ?? '');
  const [errors, setErrors] = useState<{ name?: string; message?: string; email?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState(false);

  const validate = () => {
    const next: typeof errors = {};
    if (!name.trim()) next.name = '請填寫姓名或稱呼';
    if (!message.trim()) next.message = '請寫下您的回饋';
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      next.email = '信箱格式看起來不太對，請再確認';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(undefined);
    if (!validate()) return;
    if (!isSupabaseReady) {
      setError('回饋系統暫時無法使用，請稍後再試。');
      return;
    }
    setSubmitting(true);
    try {
      await submitFeedback({
        name,
        message,
        email: email || undefined,
        eventName: eventName || undefined,
      });
      setDone(true);
      window.scrollTo(0, 0);
    } catch {
      setError('送出失敗，請稍後再試，或直接來信告訴我們。');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-cream text-brown py-12 px-4 md:px-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {done ? (
          <>
            <div className="warm-card p-10 text-center space-y-4 border-line-green">
              <h1 className="text-2xl font-extrabold text-line-green">回饋已送出！</h1>
              <p className="text-sm leading-relaxed">
                謝謝您撥空給我們回饋，每一則留言我們都會看。
                <br />
                您的意見會幫助我們把活動辦得更好 🌱
              </p>
              <Link to="/" className="btn-warm inline-block">回首頁</Link>
            </div>

            <section className="warm-card p-6 md:p-8" aria-labelledby="next-steps-title">
              <h2 id="next-steps-title" className="text-lg font-extrabold flex items-center gap-2">
                接下來，也許你會想看看
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </h2>
              <p className="mt-1 text-xs text-brown/70">剛填完回饋的你，是最容易順手多帶一件事走的時候。</p>
              <div className={`${GRID_CLASS} mt-4`}>
                {NEXT_STEPS.map((item) => (
                  <ServiceCard key={item.label} item={item} />
                ))}
              </div>
            </section>
          </>
        ) : (
          <>
            <div className="bg-base-yellow border-2 border-brown rounded-3xl p-6 md:p-8 shadow-warm">
              <span className="inline-block bg-white border border-brown text-xs font-bold px-3 py-1 rounded-full mb-2">
                活動回饋
              </span>
              <h1 className="text-2xl md:text-3xl font-extrabold">活動回饋單</h1>
              <p className="mt-2 text-sm text-brown/90">
                {eventName ? (
                  <>關於「{eventName}」，您的感想是我們最重要的養分。</>
                ) : (
                  <>參加活動後有任何想法、建議或鼓勵，都歡迎在這裡留言。</>
                )}
                <br />
                填寫大約只要一分鐘，信箱為選填、我們絕不對外公開。
              </p>
            </div>

            {error ? (
              <p
                role="alert"
                className="rounded-xl border-2 border-alert-red bg-alert-red/10 px-4 py-3 text-sm font-bold"
              >
                {error}
              </p>
            ) : null}

            <div className="bg-white border-2 border-brown rounded-3xl p-6 md:p-8 shadow-warm-lg">
              {/* 加了服務區之後，表單需要自己的標題才不會跟下方區塊糊在一起 */}
              <h2 className="text-lg font-extrabold mb-1">留下你的回饋</h2>
              <form className="grid gap-5" noValidate onSubmit={handleSubmit}>
                {params.get('event') ? null : (
                  <TextInput
                    label="活動名稱"
                    name="eventName"
                    helpText="選填。若您記得參加的活動或場次名稱，填上可幫我們對應。"
                    value={eventName}
                    onChange={(e) => setEventName(e.target.value)}
                  />
                )}
                <TextInput
                  label="姓名／稱呼"
                  name="name"
                  required
                  error={errors.name}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <TextInput
                  label="電子信箱"
                  name="email"
                  type="email"
                  helpText="選填、永不公開；若希望我們回覆您可留下。"
                  error={errors.email}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <Textarea
                  label="回饋留言"
                  name="message"
                  required
                  rows={6}
                  helpText="想到什麼都可以寫，一句話也很珍貴。"
                  error={errors.message}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                />
                <div className="flex flex-wrap items-center justify-between gap-3 mt-2">
                  <p className="text-[11.5px] leading-relaxed text-brown/70 max-w-[32ch]">
                    我們只用這些內容改進活動，不會轉作他用，也不會公開您的信箱。
                  </p>
                  <button type="submit" className="btn-warm" disabled={submitting}>
                    {submitting ? '送出中…' : '送出回饋'}
                  </button>
                </div>
              </form>
            </div>

            <section className="warm-card p-6 md:p-8" aria-labelledby="services-title">
              <h2 id="services-title" className="text-lg font-extrabold">其他服務</h2>
              <p className="mt-1 text-xs text-brown/70">如果你其實是來找這些的，從這裡直接過去。</p>

              {SERVICE_GROUPS.map((group) => (
                <div key={group.title} className="mt-4">
                  <div className="flex items-baseline gap-2 mb-2">
                    <h3 className="text-sm font-extrabold">{group.title}</h3>
                    <span className="text-[11.5px] text-brown/60">{group.note}</span>
                  </div>
                  <div className={GRID_CLASS}>
                    {group.items.map((item) => (
                      <ServiceCard key={item.to} item={item} />
                    ))}
                  </div>
                </div>
              ))}

              <p className="mt-4 rounded-2xl border-2 border-dashed border-brown bg-mint-bg px-4 py-3 text-xs leading-relaxed">
                <b className="font-heading">不是要回饋活動？</b>
                <br />
                合作邀約、講座邀請或其他聯繫，歡迎直接來信{' '}
                <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>，信件我們都會看。
              </p>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
