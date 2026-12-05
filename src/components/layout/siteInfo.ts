export type FooterInfoTopic = 'about' | 'terms' | 'privacy' | 'helpcenter' | 'contact' | 'faq';

interface InfoEntry {
  title: string;
  sections: Array<{ heading: string; body: string }>;
}

export const INFO_CONTENT: Record<Exclude<FooterInfoTopic, 'contact'>, InfoEntry> = {
  about: {
    title: 'Giới thiệu MotoFix',
    sections: [
      {
        heading: 'MotoFix là gì?',
        body: 'MotoFix là nền tảng cứu hộ xe máy lưu động, kết nối người đi xe gặp sự cố với thợ sửa xe phù hợp trong khu vực.',
      },
      {
        heading: 'Chúng tôi làm gì?',
        body: 'Khách hàng gửi vị trí và mô tả sự cố, nhận phản hồi từ thợ và xác nhận báo giá minh bạch trước khi sửa chữa.',
      },
      {
        heading: 'Cam kết vận hành',
        body: 'Thông tin hồ sơ đối tác được xét duyệt rõ ràng, chi phí từng hạng mục được thống nhất trước khi thực hiện.',
      },
    ],
  },
  terms: {
    title: 'Điều khoản sử dụng',
    sections: [
      {
        heading: '1. Phạm vi dịch vụ',
        body: 'MotoFix là nền tảng kết nối giữa khách hàng và đối tác thợ sửa xe. Việc sửa chữa và báo giá được xác nhận trực tiếp giữa hai bên trên hệ thống.',
      },
      {
        heading: '2. Trách nhiệm người dùng',
        body: 'Cung cấp thông tin liên hệ, phương tiện, vị trí và mô tả sự cố chính xác. Không sử dụng tài khoản cho mục đích gian lận.',
      },
      {
        heading: '3. Báo giá và thanh toán',
        body: 'Chi phí chỉ áp dụng sau khi khách hàng đồng ý với báo giá. Mọi hạng mục phát sinh đều cần sự chấp thuận của khách hàng.',
      },
      {
        heading: '4. Hủy đơn',
        body: 'Bạn có thể hủy đơn khi nút Hủy đơn xuất hiện trong chi tiết yêu cầu. Quyền hủy phụ thuộc vào trạng thái hiện tại của đơn.',
      },
    ],
  },
  privacy: {
    title: 'Chính sách bảo mật',
    sections: [
      {
        heading: 'Thông tin thu thập',
        body: 'Họ tên, số điện thoại, email tài khoản, danh sách phương tiện và vị trí cứu hộ khi bạn sử dụng dịch vụ.',
      },
      {
        heading: 'Mục đích sử dụng',
        body: 'Dữ liệu chỉ được dùng để xác thực tài khoản, kết nối yêu cầu cứu hộ và hỗ trợ giao dịch trên hệ thống MotoFix.',
      },
      {
        heading: 'Quyền quản lý dữ liệu',
        body: 'Bạn có thể cập nhật hồ sơ cá nhân, ảnh đại diện và danh sách xe bất kỳ lúc nào trong mục Tài khoản.',
      },
    ],
  },
  helpcenter: {
    title: 'Trung tâm trợ giúp',
    sections: [
      {
        heading: 'Gửi yêu cầu cứu hộ',
        body: 'Chọn Yêu cầu cứu hộ trên Trang chủ, xác nhận vị trí và nhập thông tin xe cùng mô tả sự cố. Sau khi thợ phản hồi, bạn có thể xem thời gian đến và mức giá dự kiến để chọn thợ.',
      },
      {
        heading: 'Báo giá và thanh toán',
        body: 'Thợ gửi báo giá sau khi kiểm tra xe. Bạn xem và xác nhận báo giá trước khi sửa chữa, rồi thanh toán trực tiếp cho thợ khi hoàn tất.',
      },
      {
        heading: 'Quản lý xe và tài khoản',
        body: 'Lưu sẵn thông tin xe tại mục Xe của tôi và cập nhật số điện thoại chính xác trong Thông tin cá nhân.',
      },
      {
        heading: 'Theo dõi đơn cứu hộ',
        body: 'Khi có yêu cầu đang xử lý, bạn có thể theo dõi trạng thái mới nhất trực tiếp tại Trang chủ hoặc mục Đơn của tôi.',
      },
      {
        heading: 'Bảo mật đăng nhập',
        body: 'Khuyến nghị đổi mật khẩu định kỳ tại mục Tài khoản > Đổi mật khẩu và đăng xuất khi dùng thiết bị công cộng.',
      },
    ],
  },
  faq: {
    title: 'Câu hỏi thường gặp',
    sections: [
      {
        heading: 'Chi phí được xác nhận khi nào?',
        body: 'Sau khi kiểm tra xe, thợ gửi báo giá chi tiết để bạn duyệt. Mức giá dự kiến trước đó giúp bạn tham khảo khi chọn thợ.',
      },
      {
        heading: 'Tôi xem lại yêu cầu ở đâu?',
        body: 'Mở Đơn của tôi, chọn đơn đang xử lý hoặc đơn trong lịch sử, rồi mở Chi tiết yêu cầu.',
      },
      {
        heading: 'Làm sao để lưu trước thông tin xe máy?',
        body: 'Vào mục Tài khoản > Xe của tôi để thêm hãng xe, dòng xe và biển số.',
      },
      {
        heading: 'Có thể dùng chung tài khoản cho Khách hàng và Thợ không?',
        body: 'Nếu tài khoản của bạn đã được cấp cả hai vai trò Khách hàng và Thợ sửa xe, nút chuyển chế độ sẽ hiển thị trong trang Tài khoản.',
      },
      {
        heading: 'Quên mật khẩu thì xử lý thế nào?',
        body: 'Chọn Quên mật khẩu tại màn hình đăng nhập để nhận hướng dẫn đặt lại mật khẩu qua email đã đăng ký.',
      },
    ],
  },
};

export const SITE_INFO_GROUPS = [
  { title: 'Về MotoFix', topics: ['about', 'terms', 'privacy'] },
  { title: 'Hỗ trợ', topics: ['helpcenter', 'contact', 'faq'] },
] as const;

const TITLES: Record<FooterInfoTopic, string> = {
  about: 'Giới thiệu',
  terms: INFO_CONTENT.terms.title,
  privacy: INFO_CONTENT.privacy.title,
  helpcenter: INFO_CONTENT.helpcenter.title,
  contact: 'Liên hệ',
  faq: INFO_CONTENT.faq.title,
};

export function isFooterInfoTopic(topic: string | undefined): topic is FooterInfoTopic {
  return topic !== undefined && Object.hasOwn(TITLES, topic);
}

export const getSiteInfoTitle = (topic: FooterInfoTopic) => TITLES[topic];

export function getSiteInfoTitles(homePath: string): Record<string, string> {
  return Object.fromEntries(
    Object.entries(TITLES).map(([topic, title]) => [`${homePath}/info/${topic}`, title]),
  );
}

export const SITE_INFO_LINK_STATE = { fromSiteInfoLink: true };
