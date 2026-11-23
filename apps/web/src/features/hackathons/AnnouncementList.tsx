import { Megaphone, Pin } from 'lucide-react';
import type { Announcement } from '@secondplanet/shared-types';

interface AnnouncementListProps {
  announcements?: Announcement[];
}

export function AnnouncementList({ announcements }: AnnouncementListProps) {
  if (!announcements?.length) {
    return (
      <div className="border-2 border-neutral-900 bg-neutral-0 dark:bg-neutral-900 text-center py-16">
        <Megaphone className="w-8 h-8 mx-auto mb-3 text-neutral-600 dark:text-neutral-400" />
        <p className="text-sm text-neutral-600 dark:text-neutral-400">暂无公告</p>
      </div>
    );
  }

  return (
    <div className="border-t border-l border-neutral-900 dark:border-neutral-700">
      {announcements.map((a) => (
        <div
          key={a.id}
          className={`p-5 border-b border-r border-neutral-900 dark:border-neutral-700 ${
            a.isPinned ? 'bg-neutral-900 text-neutral-0' : 'bg-neutral-0 dark:bg-neutral-900 hover:bg-neutral-50 dark:hover:bg-neutral-950'
          } transition-colors`}
        >
          <div className="flex items-start justify-between gap-3 mb-2">
            <h4 className={`text-lg font-bold tracking-tight ${a.isPinned ? 'text-neutral-0' : 'text-neutral-900 dark:text-neutral-50'}`}>
              {a.title}
            </h4>
            {a.isPinned && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-neutral-0/70 shrink-0">
                <Pin className="w-3.5 h-3.5" /> Pinned
              </span>
            )}
          </div>
          <p className={`text-sm whitespace-pre-line leading-relaxed ${a.isPinned ? 'text-neutral-0/80' : 'text-neutral-600 dark:text-neutral-400'}`}>
            {a.content}
          </p>
          <div className={`mt-3 pt-3 border-t text-xs font-bold uppercase tracking-widest ${a.isPinned ? 'border-neutral-0/20 text-neutral-0/40' : 'border-neutral-100 dark:border-neutral-800 text-neutral-400'}`}>
            {new Date(a.createdAt).toLocaleString('zh-CN')}
          </div>
        </div>
      ))}
    </div>
  );
}
