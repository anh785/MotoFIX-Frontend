export type CommonIssueId = 'flat-tire' | 'wont-start' | 'engine-stall' | 'brake-issue';

export interface CommonIssuePreset {
  id: CommonIssueId;
  title: string;
  description: string;
  presetText: string;
}

export const COMMON_ISSUES: readonly CommonIssuePreset[] = [
  {
    id: 'flat-tire',
    title: 'Xẹp lốp',
    description: 'Thủng lốp, cán đinh, van xì hơi cần vá hoặc thay ruột tại chỗ.',
    presetText: 'Xe bị xẹp lốp / thủng lốp, cần vá hoặc thay ruột tại chỗ.',
  },
  {
    id: 'wont-start',
    title: 'Đề không nổ',
    description: 'Bấm đề yếu hoặc không có tín hiệu, nghi hết bình hoặc hỏng củ đề.',
    presetText: 'Xe đề không nổ, nghi hết ắc quy hoặc lỗi hệ thống đề.',
  },
  {
    id: 'engine-stall',
    title: 'Chết máy',
    description: 'Xe đang chạy tự tắt máy, ngập nước hoặc hỏng bugi/kim phun.',
    presetText: 'Xe bị chết máy giữa đường, không khởi động lại được.',
  },
  {
    id: 'brake-issue',
    title: 'Phanh có vấn đề',
    description: 'Kẹt phanh, đứt dây phanh hoặc bó đĩa không thể di chuyển an toàn.',
    presetText: 'Phanh xe gặp sự cố (kẹt phanh / mất phanh), không thể chạy tiếp.',
  },
] as const;
