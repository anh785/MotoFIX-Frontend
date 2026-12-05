import { ArrowLeft, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { normalizeApiError } from '@/api/errorHandler';
import { Avatar, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { usePhase08TabSync } from '@/features/bookings/hooks/useBookingFlow';
import { formatBackendDateTime } from '@/features/bookings/utils/phase08Utils';
import { useProviderProfile, useProviderReviews } from '../hooks/useProviderData';
import styles from './ProviderReviewsPage.module.css';

export function ProviderReviewsPage() {
  usePhase08TabSync();
  const {
    data: profile,
    isLoading: profileLoading,
    isError: profileError,
    error: profileErrObj,
    refetch: refetchProfile,
  } = useProviderProfile();

  const {
    data: reviews = [],
    isLoading: reviewsLoading,
    isError: reviewsError,
    error: reviewsErrObj,
    refetch: refetchReviews,
  } = useProviderReviews(profile?.id, Boolean(profile?.id));

  const avgScore = profile?.ratingAvg != null ? profile.ratingAvg : 0;
  const ratingCount = profile?.ratingCount ?? reviews.length;

  return (
    <div className={styles.wrap}>
      <Link to="/provider/account" className={styles.backLink}>
        <ArrowLeft size={16} aria-hidden="true" />
        <span>Quay lại Tài khoản</span>
      </Link>

      <div className={styles.pageHead}>
        <h2>Đánh giá của khách hàng</h2>
      </div>

      {profileLoading || reviewsLoading ? (
        <Card padding="lg">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Skeleton height={54} width="60%" />
            <Skeleton height={92} width="100%" />
            <Skeleton height={92} width="100%" />
          </div>
        </Card>
      ) : profileError || reviewsError ? (
        <Card padding="lg">
          <ErrorState
            title="Không thể tải danh sách đánh giá"
            description={normalizeApiError(profileErrObj ?? reviewsErrObj).message}
            onRetry={() => {
              void refetchProfile();
              if (profile?.id) void refetchReviews();
            }}
          />
        </Card>
      ) : (
        <Card padding="lg">
          <div className={styles.ratingOverview}>
            <strong className={styles.avgNumber}>
              {profile?.ratingAvg != null ? avgScore.toFixed(1) : '0.0'}
            </strong>
            <div>
              <div className={styles.starRow} aria-label={`${avgScore.toFixed(1)} trên 5 sao`}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    size={18}
                    fill={star <= Math.round(avgScore) ? 'currentColor' : 'none'}
                    aria-hidden="true"
                  />
                ))}
              </div>
              <p className={styles.ratingMeta}>{ratingCount} lượt đánh giá từ khách hàng</p>
            </div>
          </div>

          {reviews.length === 0 ? (
            <div style={{ marginTop: 18 }}>
              <EmptyState
                icon={<Star size={28} />}
                title="Chưa có đánh giá nào"
                description="Khi khách hàng gửi đánh giá sau khi hoàn thành cứu hộ, nội dung sẽ hiển thị tại đây."
              />
            </div>
          ) : (
            <div className={styles.reviewsList}>
              {reviews.map((review) => {
                const customerName = review.customerName?.trim() || 'Khách hàng MotoFix';
                return (
                  <article key={review.id} className={styles.reviewCard}>
                    <div className={styles.reviewTop}>
                      <div className={styles.reviewerInfo}>
                        <Avatar name={customerName} size="sm" />
                        <b>{customerName}</b>
                      </div>
                      <span className={styles.reviewDate}>
                        {formatBackendDateTime(review.createdAt)}
                      </span>
                    </div>
                    <div className={styles.starRow} aria-label={`${review.rating} sao`}>
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          size={15}
                          fill={star <= review.rating ? 'currentColor' : 'none'}
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                    <p className={styles.reviewComment}>
                      {review.comment?.trim() || 'Khách hàng không để lại nhận xét chi tiết.'}
                    </p>
                  </article>
                );
              })}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

