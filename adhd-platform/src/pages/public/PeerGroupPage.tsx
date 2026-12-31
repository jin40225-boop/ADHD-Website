import { Schedule116 } from '@/components/ServiceYear';
import { DonateFooter } from '@/components/DonateFooter';
import { LineContact } from '@/components/LineContact';

export default function PeerGroupPage() {
  return <>
    <div className="max-w-5xl mx-auto px-4 pt-8 pb-10 text-brown">
      <header id="about" className="bg-white border-2 border-brown rounded-3xl p-6 md:p-10 shadow-warm">
        <strong className="text-lg text-[#17594f]">成人 ADHD 線上互助聚會</strong>
        <h1 className="text-[clamp(23px,7.1vw,36px)] font-black mt-2 mb-4">確診 ADHD，然後呢？</h1>
        <Schedule116 service="peer-group" />
        <p className="leading-relaxed text-lg">走出診間，手上多了一張處方箋，心裡卻還有好多問號。明明想把書讀好，為什麼總是拖到考前才翻開？工作上又漏了一封信，怎麼跟同事開口？朋友覺得我不在乎，伴侶說我沒在聽，我又該怎麼解釋？</p>
        <div className="sy-options">
          <strong>選一場就能參加，也可以兩場都報</strong>
          <div className="sy-early"><b>只報大A新手場</b><span>14:00–15:30</span></div>
          <div className="sy-late"><b>只報同儕聚會</b><span>15:30–17:00</span></div>
          <div className="sy-both"><b>兩場都參加</b><span>14:00–17:00</span></div>
        </div>
        <h2 className="text-xl font-bold mt-5">14:00–15:30　大A新手場</h2>
        <p className="mt-2 text-lg">剛確診，還不知道下一步怎麼走嗎？這一場就是為你準備的。幾位確診多年的 ADHD 夥伴會分享，當初怎麼面對學業、職場、人際相處與親密關係裡的難題。哪些方法用得上？哪些看起來簡單，試了才知道不適合自己？</p>
        <p className="mt-3 text-lg">前輩們也把剛確診時最希望有人告訴自己的事，整理成一份<strong>「新手禮包」</strong>。帶著一個診間裡來不及問完的問題來，或先聽聽大家的故事，都很歡迎。</p>
        <h2 className="text-xl font-bold mt-5">15:30–17:00　線上同儕聚會</h2>
        <p className="mt-2 text-lg">最近有什麼事一直卡著？也許你剛找到一個讓生活順一點的小方法。這段時間留給大家彼此交流。可以直接在 15:30 加入，也可以從新手場留下來繼續聊。</p>
      </header>
    </div>
    <LineContact /><DonateFooter />
  </>;
}
