import { Navigate } from 'react-router-dom';

// 保留舊網址的回首頁行為，不再提供此項服務或報名。
export default function NavigatorConsultPage() {
  return <Navigate replace to="/" />;
}
