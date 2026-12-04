import { Wallet } from 'lucide-react';
import { Card, EmptyState } from '@/components/ui';

export function ProviderRevenuePage() {
  return (
    <div style={{ width: '100%', maxWidth: 880, margin: '0 auto' }}>
      <Card padding="lg">
        <EmptyState
          icon={<Wallet size={28} />}
          title="Thống kê doanh thu"
          description="Báo cáo doanh thu thực thu từ các đơn cứu hộ đã xác nhận thanh toán sẽ được bổ sung trong giai đoạn tiếp theo."
        />
      </Card>
    </div>
  );
}
