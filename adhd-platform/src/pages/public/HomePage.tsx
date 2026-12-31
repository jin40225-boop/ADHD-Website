import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Clock, Database, Flag, PlayCircle, Sparkles, Users } from 'lucide-react';
import { UpcomingSessions } from '@/components/UpcomingSessions';
import { CollapsibleSection } from '@/components/CollapsibleSection';
import { RegisterCta, type RegisterCtaSlug } from '@/components/RegisterCta';
import { SessionHistory } from '@/components/SessionHistory';
import { DonateFooter } from '@/components/DonateFooter';
import { LineContact } from '@/components/LineContact';
import { JourneyIntegrationHero } from '@/components/JourneyIntegrationHero';
import { Schedule116, Year115 } from '@/components/ServiceYear';
// Notion 停用（2026-07 中）連結替換：報名表單改站內報名頁、資料庫改站內地圖、
// 外部連結與站內路徑。BASE 讓連結在 GitHub Pages 子路徑與本機 dev 都正確。
// 全部已溯源（2026-07-19）：新聞為原始媒體連結；LINK_2/LINK_3 影片的 Notion 頁僅是嵌入殼，
// 這裡指向台中赤子心官方 YouTube 原片。名稱原為 TODO_LINKS，會讓人誤以為還有待辦。
const BASE = import.meta.env.BASE_URL;
const LINKS = {
  LINK_1: 'https://www.knews.com.tw/news/01CEE23784ECF429098274743517F227',
  LINK_2: 'https://www.youtube.com/watch?v=q1UL5Kn51gc',
  LINK_3: 'https://www.youtube.com/watch?v=CsHqUIdz0W4',
  LINK_4: `${BASE}map`,
};

/**
 * 首頁服務卡的行動版摘要（WP9）。只在手機寬度渲染：標題、一句話、誠實報名鈕、
 * 前往專頁。文字逐字取自卡內原文，一個字都沒新寫。
 *
 * 這裡刻意不再掛一份 UpcomingSessions：完整的場次表就在下面那一按之內（以及各自的
 * 專頁），而「現在還能不能報名」已經由 RegisterCta 誠實講出來——WP8 之後那顆按鈕
 * 本身就是即時名額。多掛一份等於同一個專案在同一頁跑兩個即時元件，也會把 WP9 想省
 * 下來的高度原地加回去（實測每張卡多 600～900px）。
 */
function ServiceSummary({ title, lead, slug }: { title: string; lead: string; slug: RegisterCtaSlug }) {
  return (
    <>
      <h3 className="text-2xl font-black text-brown">{title}</h3>
      <p className="leading-relaxed text-lg font-medium text-justify text-brown">{lead}</p>
      {slug==='career' && <RegisterCta slug={slug} />}
      <Link
        className="btn-warm py-3 px-4 bg-white text-brown text-base font-bold justify-center border-2 border-brown shadow-warm"
        to={`/${slug}`}
      >
        前往專頁看完整說明
      </Link>
    </>
  );
}

export default function HomePage() {
  return (
    <div className="min-h-screen bg-cream text-brown font-body">
      <JourneyIntegrationHero />

      <div className="max-w-5xl mx-auto px-4" id="plans"><Schedule116 /><Year115 /></div>
      <svg className="hidden" height="0" width="0"><filter id="hand-drawn"><feTurbulence baseFrequency="0.01" numOctaves="3" result="noise" type="fractalNoise"></feTurbulence><feDisplacementMap in="SourceGraphic" in2="noise" scale="2" xChannelSelector="R" yChannelSelector="G"></feDisplacementMap></filter></svg>{/* 舊一頁式頁首整併：品牌列交給全站 NavBar，頁內錨點保留為「本頁快速前往」列 */}
      <nav className="w-full py-2.5 bg-base-yellow/60 border-b border-brown/20"><div className="max-w-4xl mx-auto px-4 flex flex-wrap items-center gap-2 font-bold text-brown text-sm"><span className="text-xs text-brown/70">本頁快速前往：</span><a className="nav-block bg-white text-sm" href="#about">網站緣起</a><a className="nav-block bg-white text-sm" href="#actions">實踐項目</a><a className="nav-block bg-white text-sm" href="#plans">116年活動</a><a className="nav-block bg-white text-sm" href="#line-contact">官方LINE</a></div></nav><details className="max-w-4xl mx-auto my-6 px-4" id="about"><summary className="cursor-pointer text-xl font-bold">關於網站與緣起</summary><header className="hero-section pt-10 mb-16" ><div className="absolute top-20 right-[-50px] w-96 h-96 opacity-40 animate-blob pointer-events-none"><svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg"><path d="M44.7,-76.4C58.9,-69.2,71.8,-59,79.6,-45.3C87.4,-31.7,90.2,-14.8,88.2,0.8C86.2,16.5,79.4,30.9,70.1,43.1C60.8,55.3,49,65.3,35.5,72.5C22,79.7,6.7,84.1,-8.9,83.9C-24.5,83.7,-40.4,78.9,-53.2,69.7C-66,60.5,-75.7,46.9,-81.3,31.8C-86.9,16.7,-88.4,0,-85.2,-15.2C-82,-30.4,-74.1,-44.1,-62.8,-52.9C-51.5,-61.7,-36.8,-65.7,-23.4,-73.1C-10,-80.5,2.1,-91.3,16.1,-90.8C30.1,-90.3,46,-83.5,44.7,-76.4Z" fill="#FFD6BA" transform="translate(100 100)"></path></svg></div><div className="max-w-4xl mx-auto px-4 flex flex-col items-center relative z-10"><div className="w-full space-y-8"><div className="text-center md:text-left"><div className="inline-block bg-white border-2 border-brown px-4 py-1 rounded-full text-sm font-bold shadow-warm transform -rotate-1 text-[#006064] mb-4">
                        ✨ 1 永遠比 0 大
                    </div><h1 className="font-heading text-4xl md:text-5xl font-black leading-tight text-brown">
                        嗨，歡迎來到這裡<br/><span className="text-xl md:text-2xl font-bold mt-2 block text-brown/80">一起分享生活經驗</span></h1></div><div className="bg-white/70 p-6 md:p-8 rounded-2xl border-2 border-brown/10 backdrop-blur-sm shadow-sm"><div className="font-body text-brown leading-relaxed font-medium text-justify text-lg space-y-4"><p>我從小學三年級就診斷ADHD，一路跌跌撞撞成長到大。</p><p>現在是社會工作者-身心障礙者服務中心 社工督導，同時也是受到社團法人台灣赤子心過動症協會總會鼓勵、栽培的倡議工作者。</p><p className="text-xl font-bold text-[#006064] py-1">我希望可以幫助更多像我一樣的人！</p><p>除了本職工作外，我利用下班時間及假日，正在創建各項服務。我相信 <span className="marker-highlight font-bold">從無到有本身就有價值</span>。希望能讓更多的 ADHD 家長、孩童、大A夥伴因此受益。</p><div className="bg-[#FFF9C4]/60 p-4 rounded-xl border border-brown/10 mt-4 text-brown">
                            以下是我的實踐，希望可以一路前行，替ADHD族群建構更多資源，獲得更好的環境與生活品質。<br/><span className="font-bold text-highlight mt-2 block">也衷心希望像我一樣的孩子，可以過得比我更好，這是我的初衷與祈願。</span></div></div></div><div className="bg-white/50 p-6 md:p-8 rounded-2xl border-2 border-brown/10 backdrop-blur-sm"><h3 className="font-heading text-xl font-bold text-brown mb-4 flex items-center gap-2"><Sparkles className="w-5 h-5 text-accent-orange"></Sparkles> 更進一步認識我
                    </h3><div className="grid grid-cols-1 md:grid-cols-2 gap-4"><a className="bg-white p-4 rounded-xl border-2 border-brown/20 hover:border-accent-teal hover:shadow-md transition-all group flex flex-col" href={LINKS.LINK_1} target="_blank" rel="noopener noreferrer"><div className="flex justify-between items-start mb-2"><span className="bg-[#B2EBF2] text-[#006064] text-xs font-bold px-2 py-1 rounded">新聞報導</span><ArrowUpRight className="w-4 h-4 text-brown group-hover:text-[#006064]"></ArrowUpRight></div><div className="font-bold text-brown group-hover:text-[#006064]">ADHD長大成助人者</div></a><div className="space-y-3"><a className="flex items-center justify-between bg-white p-3 rounded-xl border-2 border-brown/20 hover:border-accent-pink hover:shadow-md transition-all group" href={LINKS.LINK_2} target="_blank" rel="noopener noreferrer"><span className="text-sm font-bold text-brown">友善 ADHD 父母的環境</span><PlayCircle className="w-5 h-5 text-brown group-hover:text-[#C2185B]"></PlayCircle></a><a className="flex items-center justify-between bg-white p-3 rounded-xl border-2 border-brown/20 hover:border-accent-pink hover:shadow-md transition-all group" href={LINKS.LINK_3} target="_blank" rel="noopener noreferrer"><span className="text-sm font-bold text-brown">跟人相處這麼難嗎？</span><PlayCircle className="w-5 h-5 text-brown group-hover:text-[#C2185B]"></PlayCircle></a></div></div></div></div></div></header></details><div className="max-w-4xl mx-auto px-4 space-y-20"><section id="actions"><div className="flex items-center gap-3 mb-8 justify-center md:justify-start"><div className="w-12 h-12 bg-accent-teal rounded-full border-2 border-brown flex items-center justify-center text-brown shadow-warm"><Flag className="w-6 h-6"></Flag></div><h2 className="font-heading text-3xl font-black text-brown">我在114年開始實踐至今</h2></div><div className="grid grid-cols-1 md:grid-cols-2 gap-8"><div className="warm-card p-8 flex flex-col gap-6 bg-white hover:bg-[#F0FDF4] transition-colors"><div className="flex items-center gap-3 border-b-2 border-brown/10 pb-4"><Users className="w-8 h-8 text-[#006064]"></Users><h3 className="text-2xl font-bold text-brown">個人行動服務</h3></div><div className="space-y-4 flex-grow"><div className="bg-accent-teal/10 p-4 rounded-xl border border-accent-teal/20 relative"><div className="absolute -left-2 top-4 w-4 h-4 bg-accent-teal rounded-full border-2 border-brown"></div><strong className="block text-brown text-lg mb-1 pl-4">辦理 ADHD 成人同儕線上團體</strong><span className="text-sm text-gray-600 pl-4 block">定期聚會，建立支持網絡。</span></div><div className="bg-accent-teal/10 p-4 rounded-xl border border-accent-teal/20 relative"><div className="absolute -left-2 top-4 w-4 h-4 bg-accent-teal rounded-full border-2 border-brown"></div><strong className="block text-brown text-lg mb-1 pl-4">免費親職線上諮詢服務</strong><span className="text-sm text-gray-600 pl-4 block">成人 ADHD／專業志工陪家長討論教養難題、減壓與心理調適。</span></div></div></div><div className="warm-card p-0 flex flex-col bg-white overflow-hidden" id="database"><div className="bg-gradient-to-r from-[#FFDFD3] to-white p-8 border-b-2 border-brown/10 flex-grow"><div className="flex items-center gap-3 mb-4"><Database className="w-8 h-8 text-[#FF9E80]"></Database><h3 className="text-2xl font-bold text-brown">ADHD 就醫家長推薦資料庫</h3></div><div className="inline-block bg-[#FF9E80] text-white text-xs font-bold px-3 py-1 rounded-full mb-4 border border-brown">
                            114年版．家長共同建構
                        </div><p className="text-brown leading-relaxed mb-6 font-medium text-lg">
                            承蒙 <span className="text-[#FF9E80]">台灣ADHD交流園地</span> 與 <span className="text-[#FF9E80]">赤子心社群</span> 信任。
                            延續舊有資料庫，這是一份由家長們親身經驗匯聚而成的珍貴地圖。
                        </p></div><div className="p-6 bg-[#FFF3E0]"><a className="btn-warm w-full py-4 bg-[#FF9E80] text-white hover:scale-[1.02] shadow-warm border-brown" href={LINKS.LINK_4} target="_blank" rel="noopener noreferrer">
                            前往資料庫查詢 <ArrowRight className="w-5 h-5 ml-2"></ArrowRight></a></div></div></div></section><section id="groups"><div className="text-center mb-12"><span className="inline-block bg-base-yellow border-2 border-brown px-8 py-4 rounded-full font-black text-brown text-4xl md:text-5xl shadow-warm transform -rotate-1 mb-4">
                    116 年服務與活動
                </span></div>
{(['parent','peer-group'] as const).map(slug => (
 <section key={slug} className="bg-white border-2 border-brown rounded-3xl p-6 md:p-10 mb-10 flex flex-col gap-5">
   <ServiceSummary slug={slug}
     title={slug==='parent'?'親職線上諮詢':'確診 ADHD，然後呢？'}
     lead={slug==='parent'?'為什麼孩子老是改不了？問題一直在？我到底該怎麼辦？成人 ADHD／專業志工陪家長談教養與減壓。免費線上服務，報名後經篩選，收到確認信才算成功。':'學業、職場、人際和感情裡的煩惱，診間裡來不及談完？14:00 大A新手場，確診多年的夥伴會分享親身經驗，還準備了「新手禮包」。15:30 線上同儕聚會，可選一段或兩段一起報名。'} />
 </section>
))}
<div className="bg-white border-2 border-brown rounded-3xl p-6 md:p-10 mb-10 relative shadow-[8px_8px_0_rgba(93,64,55,0.15)] flex flex-col gap-6">
<CollapsibleSection
  label="看完整介紹"
  collapseLabel="收合介紹"
  summary={
    <ServiceSummary
      title="【成人職場及生活適應專業諮詢】免費公益線上諮詢：把卡住的地方，一起拆成可以開始的步驟 🌿"
      lead="能力沒問題，卻總在行政事務、作息轉換、時間與生活結構上卡關？"
      slug="career"
    />
  }
>
  <div className="space-y-3 text-brown">
    <h3 className="text-2xl font-black">【成人職場及生活適應專業諮詢】免費公益線上諮詢：把卡住的地方，一起拆成可以開始的步驟 🌿</h3>
    <p className="leading-relaxed text-lg font-medium text-justify">
      能力沒問題，卻總在行政事務、作息轉換、時間與生活結構上卡關？這種「局部障礙」和「整體優秀」之間的落差，最容易被誤解成不夠認真。<br />
      由專業志工 陪你把困擾拆開，建立可以立刻開始嘗試的結構化策略。每兩個月一場，Google Meet 線上進行。
    </p>
  </div>
  <div className="bg-[#FFF9C4] border-l-8 border-accent-orange p-5 rounded-r-2xl">
    <h4 className="font-bold text-brown text-lg mb-2 flex items-center gap-2"><Clock className="w-5 h-5" /> 開放報名場次</h4>
    <UpcomingSessions projectSlug="career" registerPath="/career/register" />
  </div>
  <div className="flex flex-col md:flex-row gap-3">
    <Link className="btn-warm py-4 px-6 bg-accent-blue text-brown flex-1 text-lg font-black justify-center border-2 border-brown shadow-warm" to="/career">看服務說明</Link>
    <Link className="btn-warm py-4 px-6 bg-white text-brown flex-1 text-lg font-bold justify-center border-2 border-brown shadow-warm" to="/career/register">前往填寫報名表</Link>
  </div>
</CollapsibleSection>
</div>

{/* 協辦活動綜合專欄（2026-08-10 新增）。這裡刻意只放入口與感謝，不把合作案內容
    複製一份過來——合作案會一直增加，複製等於每加一個就要改首頁。 */}
<div className="bg-white border-2 border-brown rounded-3xl p-6 md:p-10 mb-10 relative shadow-[8px_8px_0_rgba(93,64,55,0.15)] flex flex-col gap-6">
  <div className="space-y-3 text-brown">
    <div className="flex items-center gap-2 flex-wrap">
      <span className="session-tag bg-accent-teal text-brown">協辦</span>
      <h3 className="text-2xl font-black">協辦活動・與各單位合作的講座與座談</h3>
    </div>
    <p className="leading-relaxed text-lg font-medium text-justify">
      這裡收錄與其他單位合作的活動。<strong>報名一律在主辦單位的表單完成，不經過本站。</strong>
    </p>
  </div>
  <div className="flex flex-col md:flex-row gap-3">
    <Link className="btn-warm py-4 px-6 bg-accent-teal text-brown flex-1 text-lg font-black justify-center border-2 border-brown shadow-warm" to="/co-host">前往協辦活動專欄</Link>
  </div>
</div>
<CollapsibleSection label="👣 活動軌跡・已完成場次" collapseLabel="收合活動軌跡">
<SessionHistory
  title="👣 活動軌跡・已完成場次"
  description="這些是我們過去美好的回憶！各項服務的場次全部永久留存，讓新朋友看見這個社群的累積。"
  projects={[
    { slug: 'peer-group', label: '線上團體' },
    { slug: 'parent', label: '親職線上諮詢' },
    { slug: 'career', label: '職場諮詢' },
    { slug: 'co-host', label: '協辦活動' },
  ]}
/>
</CollapsibleSection>
</section></div><LineContact />
<DonateFooter />
    </div>
  );
}
