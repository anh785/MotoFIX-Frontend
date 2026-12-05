import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  FileText,
  MessageSquare,
  Navigation,
  Wrench,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { getBookingByIdApi } from '@/features/bookings/api/bookingApi';
import { getIncomingOffersApi } from '@/features/provider/api/providerApi';
import { useAuthStore } from '@/stores/authStore';
import { cn } from '@/utils/cn';
import { resolveActiveRole } from '@/utils/roles';
import { type AppNotification, useNotificationStore } from '../store/notificationStore';
import styles from './NotificationBell.module.css';

function renderNotifIcon(eventType: string) {
  switch (eventType) {
    case 'CHAT_MESSAGE':
      return <MessageSquare size={15} />;
    case 'QUOTE_NEW':
    case 'QUOTE_REVISED':
    case 'QUOTE_ACCEPTED':
    case 'QUOTE_ROLLBACK':
      return <FileText size={15} />;
    case 'BOOKING_STATUS_CHANGED':
      return <Navigation size={15} />;
    case 'BOOKING_CANCELLED':
      return <AlertTriangle size={15} />;
    default:
      return <Wrench size={15} />;
  }
}

function formatNotifTime(tsMs: number): string {
  return new Date(tsMs).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function NotificationBell() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);
  const userId = user?.id;

  const items = useNotificationStore((state) => state.items);
  const markAsRead = useNotificationStore((state) => state.markAsRead);
  const markAllAsRead = useNotificationStore((state) => state.markAllAsRead);

  const [open, setOpen] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  if (activeRole !== 'CUSTOMER' && activeRole !== 'PROVIDER') {
    return null;
  }

  const unreadCount = items.filter((item) => !item.read).length;

  const handleItemClick = async (item: AppNotification) => {
    if (!userId || verifyingId) return;
    markAsRead(userId, activeRole, item.id);
    setVerifyingId(item.id);

    try {
      if (activeRole === 'PROVIDER' && item.eventType === 'OFFER_NEW' && item.offerId) {
        const offers = await getIncomingOffersApi();
        const found = offers.find((offer) => offer.offerId === item.offerId);
        if (!found) {
          toast.info('Yêu cầu cứu hộ này đã hết hạn hoặc không còn khả dụng.');
          return;
        }
        setOpen(false);
        navigate(`/provider/offers/${item.offerId}`);
        return;
      }

      if (item.bookingId) {
        const booking = await getBookingByIdApi(item.bookingId);
        const basePath = activeRole === 'CUSTOMER' ? '/customer' : '/provider';

        if (activeRole === 'PROVIDER' && booking.status === 'SEARCHING' && item.offerId) {
          setOpen(false);
          navigate(`/provider/accepted-offers/${item.offerId}`);
          return;
        }

        if (item.openChat && booking.status !== 'SEARCHING') {
          setOpen(false);
          navigate(`${basePath}/bookings/${booking.id}?chat=1`);
          return;
        }

        setOpen(false);
        navigate(`${basePath}/bookings/${booking.id}`);
        return;
      }
    } catch {
      toast.error('Thông báo này không còn khả dụng hoặc bạn không còn quyền truy cập.', {
        id: 'notif-unavailable',
      });
    } finally {
      setVerifyingId(null);
    }
  };

  return (
    <div ref={containerRef} className={styles.wrap}>
      <button
        type="button"
        className={styles.bellBtn}
        aria-label={unreadCount > 0 ? `Thông báo (${unreadCount} chưa xem)` : 'Thông báo'}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <Bell size={18} />
        {unreadCount > 0 && (
          <span className={styles.badge} data-testid="notification-unread-badge">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <section className={styles.popover} role="dialog" aria-label="Trung tâm thông báo">
          <header className={styles.popHeader}>
            <div className={styles.popTitleWrap}>
              <strong className={styles.popTitle}>Thông báo</strong>
              {unreadCount > 0 && <span className={styles.popCount}>{unreadCount} mới</span>}
            </div>
            <button
              type="button"
              className={styles.markAllBtn}
              disabled={unreadCount === 0}
              onClick={() => markAllAsRead(userId, activeRole)}
            >
              <CheckCheck size={14} />
              Đánh dấu tất cả đã đọc
            </button>
          </header>

          <div className={styles.list}>
            {items.length === 0 ? (
              <div className={styles.empty}>
                <Bell size={22} />
                <strong>Chưa có thông báo mới trong phiên này.</strong>
                <span>Các cập nhật đơn cứu hộ và tin nhắn realtime sẽ xuất hiện tại đây.</span>
              </div>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={verifyingId === item.id}
                  className={cn(styles.itemBtn, !item.read && styles.itemUnread)}
                  onClick={() => void handleItemClick(item)}
                >
                  <span className={styles.itemIcon}>{renderNotifIcon(item.eventType)}</span>
                  <span className={styles.itemBody}>
                    <span className={styles.itemTop}>
                      <span className={styles.itemTitle}>{item.title}</span>
                      {!item.read && <span className={styles.unreadDot} aria-label="Chưa đọc" />}
                    </span>
                    <span className={styles.itemText}>{item.body}</span>
                    <span className={styles.itemTime}>{formatNotifTime(item.createdAtMs)}</span>
                  </span>
                </button>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
}
