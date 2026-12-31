import { CalendarDays, Clock, Video } from 'lucide-react';
import { Schedule116, ParentNotice } from '@/components/ServiceYear';
import { DonateFooter } from '@/components/DonateFooter';
import { LineContact } from '@/components/LineContact';
import './parent-consult.css';

export default function ParentConsultPage() {
  return <>
    <div className="max-w-5xl mx-auto px-4 pb-10 text-brown">
      <section className="sy-plan pc-panel" aria-label="親職線上諮詢活動預告">
        <header id="about">
          <strong>成人 ADHD／專業志工　免費線上服務</strong>
          <h1>親職線上諮詢</h1>
          <p className="pc-question"><span>為什麼孩子老是改不了？</span><span>問題一直在？</span><span>我到底該怎麼辦？</span></p>
          <Schedule116 service="parent" />
          <p>你提醒孩子該寫功課了，他答應得很快。半小時後，書包還在原地。你再問一次，他說「我知道啦！」你也很想知道，既然知道，為什麼每天都要重來一次？</p>
          <p>我們可以一起回頭看看那半小時。孩子是停不下手上的事、坐下來卻不知道從哪一題開始，還是寫到一半就分心了？找到最難的那一步，再一起想想，明天能換個什麼做法。</p>
          <p className="pc-care"><strong>也想問問你，最近過得好嗎？</strong> 如果你最想談的是「我已經很累了，怎麼才能少發一點脾氣？」這一小時，也可以先談你自己。</p>
          <p className="pc-service">這項免費線上服務由 ADHD 成人與專業人員擔任志工，陪伴 ADHD 兒少與家長。志工會分享自己的生命經驗，和你討論教養困難、減輕壓力的方法與心理調適。</p>
        </header>
        <div className="pc-meta">
          <span><Clock size={19} aria-hidden />免費・每組 60 分鐘</span>
          <span><Video size={20} aria-hidden />Google Meet 線上進行</span>
          <span><CalendarDays size={19} aria-hidden />每時段可多人申請，錄取一組</span>
        </div>
        <p className="my-4">開放申請後，同一時段可收多份申請，經篩選後每時段只錄取一組。收到錄取確認才算預約成功。</p>
        <ParentNotice />
      </section>
    </div>
    <LineContact /><DonateFooter />
  </>;
}
