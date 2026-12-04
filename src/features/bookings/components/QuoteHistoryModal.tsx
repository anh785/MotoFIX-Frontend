import { useMemo } from 'react';
import { Badge, Button, Modal } from '@/components/ui';
import { formatDateTimeShort, formatVnd } from '@/features/provider/utils/offerFormat';
import { QUOTE_STATUS_META, type QuoteResponse } from '@/types/booking';
import styles from './QuoteComponents.module.css';

export interface QuoteHistoryModalProps {
  open: boolean;
  onClose: () => void;
  quotes: readonly QuoteResponse[];
}

export function QuoteHistoryModal({ open, onClose, quotes }: QuoteHistoryModalProps) {
  const sorted = useMemo(() => [...quotes].sort((a, b) => b.version - a.version), [quotes]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Lịch sử phiên bản báo giá"
      footer={<Button onClick={onClose}>Đóng</Button>}
    >
      <div className={styles.historyList}>
        {sorted.length === 0 ? (
          <p className={styles.historyMeta}>Chưa có báo giá nào cho đơn cứu hộ này.</p>
        ) : (
          sorted.map((q) => {
            const st = QUOTE_STATUS_META[q.status] ?? { label: q.status, tone: 'neutral' as const };
            return (
              <article key={q.id} className={styles.historyItem}>
                <div className={styles.historyHead}>
                  <div>
                    <strong>Phiên bản v{q.version}</strong>
                    <div className={styles.historyMeta}>
                      Tạo: {formatDateTimeShort(q.createdAt) ?? q.createdAt}
                      {q.respondedAt
                        ? ` · Phản hồi: ${formatDateTimeShort(q.respondedAt) ?? q.respondedAt}`
                        : ''}
                    </div>
                  </div>
                  <Badge tone={st.tone}>{st.label}</Badge>
                </div>

                <p className={styles.diagnosisText}>{q.diagnosisNote}</p>

                <div className={styles.tableWrap}>
                  <table className={styles.quoteTable}>
                    <tbody>
                      {q.items.map((item) => (
                        <tr key={item.id}>
                          <td>
                            {item.name} ({item.itemType === 'LABOR' ? 'Công sửa' : 'Phụ tùng'} · SL{' '}
                            {item.quantity})
                          </td>
                          <td className={styles.right}>{formatVnd(item.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className={styles.totalBar}>
                  <span>Tổng cộng</span>
                  <strong>{formatVnd(q.totalAmount)}</strong>
                </div>
              </article>
            );
          })
        )}
      </div>
    </Modal>
  );
}
