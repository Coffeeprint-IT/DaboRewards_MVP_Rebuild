import { AdminSidebar } from '../components/AdminSidebar';
import { MessageSquare, Loader2, Star, Check, Circle } from 'lucide-react';
import { useState, useEffect } from 'react';
import { listAdminFeedback, markFeedbackRead } from '@dabo/services';
import type { FeedbackEntry } from '@dabo/services';

export function AdminFeedback() {
  const [items, setItems] = useState<FeedbackEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const load = () => { setLoading(true); listAdminFeedback().then(setItems).finally(() => setLoading(false)); };
  useEffect(() => { load(); }, []);

  const toggleRead = async (f: FeedbackEntry) => {
    await markFeedbackRead(f.id, !f.is_read);
    setItems((prev) => prev.map((x) => x.id === f.id ? { ...x, is_read: !f.is_read } : x));
  };

  const filtered = filter === 'unread' ? items.filter((f) => !f.is_read) : items;
  const unread = items.filter((f) => !f.is_read).length;

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />
      <div className="md:ml-64 mt-14 md:mt-0">
        <div className="p-8">
          <div className="mb-6">
            <h1 className="text-gray-900 text-3xl font-bold flex items-center gap-2"><MessageSquare className="w-7 h-7 text-[#8215E8]" /> Feedback</h1>
            <p className="text-gray-600 mt-2">What users are telling us about the app. {unread > 0 && <span className="text-[#FC6868] font-semibold">{unread} unread</span>}</p>
          </div>

          <div className="flex gap-1 bg-gray-100 rounded-xl p-1 mb-6 max-w-[220px]">
            {(['all', 'unread'] as const).map((f) => (
              <button key={f} onClick={() => setFilter(f)}
                className={`flex-1 py-2 rounded-lg text-sm font-semibold capitalize ${filter === f ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'}`}>
                {f}{f === 'unread' && unread > 0 ? ` (${unread})` : ''}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <div className="rounded-3xl bg-white border border-dashed border-gray-300 p-12 text-center text-gray-500">No feedback {filter === 'unread' ? 'unread' : 'yet'}.</div>
          ) : (
            <div className="space-y-3">
              {filtered.map((f) => (
                <div key={f.id} className={`rounded-2xl border p-4 shadow-sm ${f.is_read ? 'bg-white border-gray-200' : 'bg-[#8215E8]/[0.03] border-[#8215E8]/30'}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        {!f.is_read && <span className="w-2 h-2 rounded-full bg-[#FC6868] flex-shrink-0" />}
                        <span className="font-bold text-gray-900">{f.user_name || 'Anonymous'}</span>
                        {f.user_phone && <span className="text-gray-400 text-xs">{f.user_phone}</span>}
                        {f.category && <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#8215E8]/10 text-[#8215E8] capitalize">{f.category}</span>}
                        {f.rating != null && (
                          <span className="flex items-center gap-0.5">
                            {Array.from({ length: 5 }).map((_, i) => (
                              <Star key={i} className={`w-3.5 h-3.5 ${i < (f.rating ?? 0) ? 'text-[#FEBF46] fill-[#FEBF46]' : 'text-gray-300'}`} />
                            ))}
                          </span>
                        )}
                      </div>
                      <p className="text-gray-700 text-sm whitespace-pre-line">{f.message}</p>
                      <p className="text-gray-400 text-xs mt-2">{new Date(f.created_at).toLocaleString()}</p>
                    </div>
                    <button onClick={() => toggleRead(f)} title={f.is_read ? 'Mark unread' : 'Mark read'}
                      className={`flex-shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold ${f.is_read ? 'bg-gray-100 text-gray-500' : 'bg-[#8215E8] text-white'}`}>
                      {f.is_read ? <Circle className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
                      {f.is_read ? 'Read' : 'Mark read'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
