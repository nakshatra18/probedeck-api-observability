import { ArrowLeft, SearchX } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return <div className="not-found"><span className="empty-mark"><SearchX size={19} /></span><p className="eyebrow">404 / NOT FOUND</p><h1>This route is outside the signal.</h1><p>The page may have moved or the address may be incorrect.</p><Link to="/dashboard" className="button button-primary"><ArrowLeft size={15} />Back to overview</Link></div>;
}
