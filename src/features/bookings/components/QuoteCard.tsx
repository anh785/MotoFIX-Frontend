import { Check } from 'lucide-react';
import { Badge, Button, type BadgeTone } from '@/components/ui';
import { formatDateTimeShort, formatVnd } from '@/features/provider/utils/offerFormat';
import { QUOTE_STATUS_META, type QuoteResponse } from '@/types/booking';
import styles from './QuoteComponents.module.css';

export interface QuoteCardProps {
  quote: QuoteResponse;
  role: 'CUSTOMER' | 'PROVIDER';
  comparedAcceptedQuote?: QuoteResponse | null;
  canAccept?: boolean;
  acceptLoading?: boolean;
  onAcceptClick?: (quote: QuoteResponse) => void;
}

export function QuoteCard({
  quote,
  role,
  comparedAcceptedQuote = null,
  canAccept = false,
  acceptLoading = false,
  onAcceptClick,
}: QuoteCardProps) {
  const statusMeta = QUOTE_STATUS_META[quote.status] ?? {
    label: quote.status,
    tone: 'neutral' as BadgeTone,
  };
  const showDiff =
    quote.status === 'PENDING' &&
    comparedAcceptedQuote != null &&
    comparedAcceptedQuote.id !== quote.id;
  const diffAmount = showDiff ? quote.totalAmount - comparedAcceptedQuote.totalAmount : 0;

  return (
    <article className={styles.quoteCard} aria-label={`Báo giá phiên bản v${quote.version}`}>
      <div className={styles.quoteHead}>
        <div className={styles.quoteHeadTitle}>
          <span className={styles.eyebrow}>PHIÊN BẢN V{quote.version}</span>
          <h3>
            {quote.status === 'PENDING'
              ? 'Báo giá cần xác nhận'
              : quote.status === 'ACCEPTED'
                ? 'Báo giá đang áp dụng'
                : `Báo giá v${quote.version}`}
          </h3>
        </div>
        <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
      </div>

      <div className={styles.quoteBody}>
        <div className={styles.diagnosisBox}>
          <span className={styles.diagnosisLabel}>Chẩn đoán của thợ</span>
          <p className={styles.diagnosisText}>{quote.diagnosisNote}</p>
        </div>

        {showDiff && comparedAcceptedQuote && (
          <div className={styles.diffNotice} role="status">
            <strong>So sánh với bản đang áp dụng v{comparedAcceptedQuote.version}:</strong> Tổng
            tiền thay đổi{' '}
            {diffAmount >= 0 ? `+${formatVnd(diffAmount)}` : `-${formatVnd(Math.abs(diffAmount))}`}{' '}
            (từ {formatVnd(comparedAcceptedQuote.totalAmount)} thành {formatVnd(quote.totalAmount)}
            ). Bản v{comparedAcceptedQuote.version} vẫn giữ hiệu lực cho đến khi khách chấp nhận bản
            mới.
          </div>
        )}

        <div className={styles.tableWrap}>
          <table className={styles.quoteTable}>
            <thead>
              <tr>
                <th>Hạng mục</th>
                <th className={styles.right}>SL × Đơn giá</th>
                <th className={styles.right}>Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              {quote.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div className={styles.itemName}>{item.name}</div>
                    {item.description && <div className={styles.itemDesc}>{item.description}</div>}
                    <div className={styles.itemMeta}>
                      <Badge tone={item.itemType === 'LABOR' ? 'info' : 'neutral'}>
                        {item.itemType === 'LABOR' ? 'Công sửa' : 'Phụ tùng'}
                      </Badge>
                    </div>
                  </td>
                  <td className={styles.right}>
                    {item.quantity} × {formatVnd(item.unitPrice)}
                  </td>
                  <td className={styles.right}>
                    <strong>{formatVnd(item.amount)}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className={styles.totalBar}>
          <div>
            <span>Tổng chi phí chính thức</span>
            <div style={{ fontSize: 11.5, color: 'var(--subtext)' }}>
              Tạo lúc {formatDateTimeShort(quote.createdAt) ?? quote.createdAt}
            </div>
          </div>
          <strong>{formatVnd(quote.totalAmount)}</strong>
        </div>

        {role === 'CUSTOMER' && quote.status === 'PENDING' && canAccept && onAcceptClick && (
          <Button
            type="button"
            fullWidth
            size="lg"
            loading={acceptLoading}
            leftIcon={<Check size={16} />}
            onClick={() => onAcceptClick(quote)}
          >
            Chấp nhận báo giá v{quote.version}
          </Button>
        )}
      </div>
    </article>
  );
}
