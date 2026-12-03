import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/errorHandler';
import * as authApi from '@/features/auth/api/authApi';
import * as mediaApi from '@/features/media/api/mediaApi';
import { ProfilePage } from '@/features/profile/pages/ProfilePage';
import { useAuthStore } from '@/stores/authStore';

function renderProfile() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ProfilePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().setSession('tok-1', {
      id: 'u-1',
      fullName: 'Nguyen Van A',
      email: 'a@motofix.test',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: 'MALE',
    });

    vi.spyOn(authApi, 'getCurrentUserProfileApi').mockResolvedValue({
      id: 'u-1',
      fullName: 'Nguyen Van A',
      email: 'a@motofix.test',
      phone: '0901234567',
      avatarUrl: null,
      status: 'active',
      roles: ['CUSTOMER'],
      createdAt: '2026-01-01T00:00:00',
      updatedAt: '2026-01-01T00:00:00',
      gender: 'MALE',
      currentRole: 'CUSTOMER',
    });
  });

  it('keeps email read-only and updates profile cache + store on save', async () => {
    const user = userEvent.setup();
    const updateSpy = vi.spyOn(authApi, 'updateUserProfileApi').mockResolvedValue({
      id: 'u-1',
      fullName: 'Nguyen Van B',
      email: 'a@motofix.test',
      phone: '0909998887',
      avatarUrl: null,
      status: 'active',
      roles: ['CUSTOMER'],
      createdAt: '2026-01-01T00:00:00',
      updatedAt: '2026-01-02T00:00:00',
      gender: 'FEMALE',
      currentRole: 'CUSTOMER',
    });

    renderProfile();

    const emailInput = (await screen.findByLabelText(/Email/i)) as HTMLInputElement;
    expect(emailInput.disabled).toBe(true);
    expect(emailInput.value).toBe('a@motofix.test');

    const nameInput = screen.getByLabelText(/Họ và tên/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Nguyen Van B');

    const phoneInput = screen.getByLabelText(/Số điện thoại/i);
    await user.clear(phoneInput);
    await user.type(phoneInput, '0909998887');

    await user.selectOptions(screen.getByLabelText(/Giới tính/i), 'FEMALE');
    await user.click(screen.getByRole('button', { name: /Lưu thông tin/i }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith({
        fullName: 'Nguyen Van B',
        phone: '0909998887',
        gender: 'FEMALE',
      });
      expect(useAuthStore.getState().user?.fullName).toBe('Nguyen Van B');
    });
  });

  it('stops save if media upload fails without updating profile', async () => {
    const user = userEvent.setup();
    const uploadSpy = vi
      .spyOn(mediaApi, 'uploadMediaApi')
      .mockRejectedValue(new ApiError({ status: 503, message: 'Lỗi tải ảnh lên.' }));
    const updateSpy = vi.spyOn(authApi, 'updateUserProfileApi');

    // Mock URL.createObjectURL in jsdom
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:mock-preview'),
      revokeObjectURL: vi.fn(),
    });

    renderProfile();
    await screen.findByLabelText(/Họ và tên/i);

    const fileInput = screen.getByLabelText(/Chọn ảnh đại diện/i) as HTMLInputElement;
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'avatar.png', {
      type: 'image/png',
    });
    await user.upload(fileInput, pngFile);
    await user.click(screen.getByRole('button', { name: /Lưu thông tin/i }));

    expect(await screen.findByText('Lỗi tải ảnh lên.')).toBeInTheDocument();
    expect(uploadSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy).not.toHaveBeenCalled();
  });
});
