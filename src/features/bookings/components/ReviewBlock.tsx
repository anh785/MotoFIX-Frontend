import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { AlertCircle, CheckCircle2, Clock, Star } from 'lucide-react';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import { Button } from '@/components/ui';
import { analytics } from '@/services/analytics';
import type { ActiveBooking, ReviewResponse } from '@/types/booking';
import { cn } from '@/utils/cn';
import { useCreateReviewMutation } from '../hooks/useBookingFlow';
import { formatBackendDateTime, getReviewEligibility } from '../utils/phase08Utils';
import styles from './ReviewBlock.module.css';

interface ReviewBlockProps {
  booking: ActiveBooking;
  onRefetchBooking: () => void;
}

const RATING_LABELS: Record<number, string> = {
  1: '1/5 · Chưa hài lòng',
  2: '2/5 · Cần cải thiện',
  3: '3/5 · Bình thường',
  4: '4/5 · Hài lòng',
  5: '5/5 · Rất hài lòng',
};

export function ReviewBlock({ booking, onRefetchBooking }: ReviewBlockProps) {
  const [rating, setRating] = useState<number>(0);
  const [comment, setComment] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedReview, setSubmittedReview] = useState<ReviewResponse | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const submitLockRef = useRef(false);

  const createReviewMutation = useCreateReviewMutation(booking.id, booking.providerId);
  const eligibility = getReviewEligibility(booking, nowMs);

  useEffect(() => {
    if (eligibility.state !== 'ELIGIBLE') return;
    const intervalMs = eligibility.remainingMs <= 10 * 60 * 1000 ? 1000 : 60_000;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => clearInterval(timer);
  }, [eligibility.state, eligibility.remainingMs]);

  if (booking.status !== 'COMPLETED') {
    return null;
  }

  if (eligibility.state === 'REVIEWED' || submittedReview) {
    return (
      <section className={styles.reviewSection} aria-label="Đánh giá của bạn">
        <h3 className={styles.reviewHeading}>Đánh giá của bạn</h3>
        <div className={cn(styles.infoBanner, styles.infoSuccess)}>
          <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <span>Cảm ơn bạn đã gửi đánh giá cho thợ sửa xe trong đơn cứu hộ này.</span>
        </div>
        {submittedReview && (
          <div className={styles.submittedBox}>
            <div
              className={styles.submittedStars}
              aria-label={`${submittedReview.rating} trên 5 sao`}
            >
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  size={15}
                  fill={star <= submittedReview.rating ? 'currentColor' : 'none'}
                  aria-hidden="true"
                />
              ))}
            </div>
            {submittedReview.comment && (
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text)' }}>
                {submittedReview.comment}
              </p>
            )}
          </div>
        )}
      </section>
    );
  }

  if (eligibility.state === 'EXPIRED') {
    return (
      <section className={styles.reviewSection} aria-label="Hết hạn đánh giá">
        <h3 className={styles.reviewHeading}>Đánh giá thợ sửa xe</h3>
        <div className={cn(styles.infoBanner, styles.infoMuted)}>
          <Clock size={17} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <span>
            Thời hạn đánh giá là 7 ngày (168 giờ) kể từ khi hoàn tất thanh toán
            {booking.reviewDeadline
              ? ` (hết hạn lúc ${formatBackendDateTime(booking.reviewDeadline)})`
              : ''}
            . Đơn này đã hết hạn đánh giá.
          </span>
        </div>
      </section>
    );
  }

  const handleStarKeyDown = (starValue: number, e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      setRating(Math.min(5, starValue + 1));
      setFormError(null);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      setRating(Math.max(1, starValue - 1));
      setFormError(null);
    }
  };

  const handleSubmit = async () => {
    if (submitLockRef.current || createReviewMutation.isPending) return;
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      setFormError('Vui lòng chọn điểm đánh giá từ 1 đến 5 sao.');
      return;
    }

    const currentEligibility = getReviewEligibility(booking, Date.now());
    if (currentEligibility.state === 'EXPIRED') {
      setNowMs(Date.now());
      setFormError(
        'Thời hạn đánh giá cho đơn cứu hộ đã kết thúc (tối đa 168 giờ sau khi hoàn tất thanh toán).',
      );
      return;
    }

    submitLockRef.current = true;
    setFormError(null);
    try {
      const trimmedComment = comment.trim();
      const created = await createReviewMutation.mutateAsync({
        rating,
        ...(trimmedComment ? { comment: trimmedComment } : {}),
      });
      analytics.trackReviewSubmitted(booking.id, {
        rating: created.rating,
        hasComment: Boolean(trimmedComment),
      });
      setSubmittedReview(created);
      toast.success('Đã gửi đánh giá thợ thành công!');
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setFormError(apiErr.message);
      toast.error(apiErr.message, { id: `review-submit-err-${apiErr.status}` });
      if (
        apiErr.status === 400 ||
        apiErr.status === 403 ||
        apiErr.status === 409 ||
        apiErr.isTimeout ||
        apiErr.status === 0
      ) {
        onRefetchBooking();
      }
    } finally {
      submitLockRef.current = false;
    }
  };

  return (
    <section className={styles.reviewSection} aria-label="Đánh giá thợ sửa xe">
      <div>
        <h3 className={styles.reviewHeading}>Đánh giá thợ sửa xe</h3>
        <p className={styles.deadlineNote}>
          {eligibility.remainingText}
          {booking.reviewDeadline
            ? ` · Hạn tới ${formatBackendDateTime(booking.reviewDeadline)}`
            : ''}
        </p>
      </div>

      {formError && (
        <div className={styles.errorBanner} role="alert">
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <span>{formError}</span>
        </div>
      )}

      <div className={styles.starsInput} role="group" aria-label="Chọn số sao đánh giá">
        {[1, 2, 3, 4, 5].map((starValue) => {
          const selected = starValue <= rating;
          return (
            <button
              key={starValue}
              type="button"
              className={cn(styles.starBtn, selected && styles.starSelected)}
              aria-label={`${starValue} sao`}
              aria-pressed={starValue === rating}
              onClick={() => {
                setRating(starValue);
                setFormError(null);
              }}
              onKeyDown={(e) => handleStarKeyDown(starValue, e)}
            >
              <Star size={20} fill={selected ? 'currentColor' : 'none'} aria-hidden="true" />
            </button>
          );
        })}
        {rating > 0 && <span className={styles.ratingCaption}>{RATING_LABELS[rating]}</span>}
      </div>

      <div className={styles.commentField}>
        <label htmlFor={`review-comment-${booking.id}`} className={styles.commentLabel}>
          Nhận xét (không bắt buộc)
        </label>
        <textarea
          id={`review-comment-${booking.id}`}
          className={styles.commentInput}
          rows={3}
          maxLength={1000}
          placeholder="Chia sẻ trải nghiệm về tốc độ, tay nghề và thái độ phục vụ của thợ..."
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
      </div>

      <div>
        <Button
          type="button"
          loading={createReviewMutation.isPending}
          onClick={() => void handleSubmit()}
        >
          Gửi đánh giá
        </Button>
      </div>
    </section>
  );
}
