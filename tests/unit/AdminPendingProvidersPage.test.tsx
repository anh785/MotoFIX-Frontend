import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as adminApi from '@/features/admin/api/adminApi';
import { AdminPendingProvidersPage } from '@/features/admin/pages/AdminPendingProvidersPage';
import { useAuthStore } from '@/stores/authStore';
import type { ProviderProfileResponse } from '@/types/provider';

vi.mock('@/components/map/MotoFixMap', () => ({
  MotoFixMap: () => <div data-testid="mock-motofix-map" />,
}));

function buildProvider(id: string, name: string): ProviderProfileResponse {
  return {
    id,
    businessName: name,
    idDocumentUrl:
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    businessLicenseUrl: null,
    address: '227 Nguyễn Văn Cừ, Q.5, TP.HCM',
    baseLat: 10.7629,
    baseLng: 106.6821,
    serviceRadiusKm: 5,
    approvalStatus: 'PENDING',
    rejectionReason: null,
    isActive: false,
    ratingAvg: null,
    ratingCount: 0,
    createdAt: '2026-12-05T08:00:00',
    updatedAt: '2026-12-05T08:05:00',
  };
}

function renderPendingPage(initialUrl = '/admin/providers') {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialUrl]}>
        <Routes>
          <Route path="/admin/providers" element={<AdminPendingProvidersPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AdminPendingProvidersPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    useAuthStore.getState().setSession('admin-tok-1', {
      id: 'admin-1',
      fullName: 'Admin MotoFix',
      email: 'admin@motofix.test',
      roles: ['ADMIN'],
      currentRole: 'ADMIN',
      gender: null,
    });
  });

  it('renders pending list, validates reject reason, submits once and avoids storage leaks', async () => {
    const provider = buildProvider('prov-uuid-1', 'Tiệm Sửa Xe Minh Tâm');
    let listCalls = 0;

    vi.spyOn(adminApi, 'getPendingProvidersApi').mockImplementation(async (page = 0) => {
      listCalls += 1;
      return {
        content: listCalls > 1 ? [] : [provider],
        page,
        size: 10,
        totalElements: listCalls > 1 ? 0 : 1,
        totalPages: 1,
        first: true,
        last: true,
      };
    });

    const rejectSpy = vi
      .spyOn(adminApi, 'rejectProviderApi')
      .mockResolvedValue({ ...provider, approvalStatus: 'REJECTED', rejectionReason: 'Ảnh mờ' });

    renderPendingPage();

    expect(await screen.findAllByText('Tiệm Sửa Xe Minh Tâm')).not.toHaveLength(0);
    expect(screen.getByText('1 hồ sơ PENDING')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Xem chi tiết' })[0]);

    const detailDialog = await screen.findByRole('dialog', { name: 'Chi tiết hồ sơ xét duyệt' });
    expect(within(detailDialog).getByText('227 Nguyễn Văn Cừ, Q.5, TP.HCM')).toBeInTheDocument();
    expect(
      within(detailDialog).getByText(/Thợ không cung cấp giấy phép kinh doanh/i),
    ).toBeInTheDocument();

    fireEvent.click(within(detailDialog).getByRole('button', { name: 'Từ chối hồ sơ' }));
    const rejectDialog = await screen.findByRole('dialog', { name: 'Từ chối hồ sơ thợ sửa xe' });

    // Whitespace-only must fail validation
    const textarea = within(rejectDialog).getByLabelText(/Lý do từ chối/i);
    fireEvent.change(textarea, { target: { value: '    ' } });
    fireEvent.click(within(rejectDialog).getByRole('button', { name: 'Xác nhận từ chối' }));
    expect(
      await within(rejectDialog).findByText(/Vui lòng nhập lý do từ chối hồ sơ/i),
    ).toBeInTheDocument();
    expect(rejectSpy).not.toHaveBeenCalled();

    // Valid reason submits once
    fireEvent.change(textarea, { target: { value: '  Ảnh CCCD bị mờ  ' } });
    fireEvent.click(within(rejectDialog).getByRole('button', { name: 'Xác nhận từ chối' }));

    await waitFor(() => {
      expect(rejectSpy).toHaveBeenCalledTimes(1);
      expect(rejectSpy).toHaveBeenCalledWith('prov-uuid-1', 'Ảnh CCCD bị mờ');
    });

    expect(JSON.stringify(localStorage)).not.toContain('data:image/png');
    expect(JSON.stringify(sessionStorage)).not.toContain('data:image/png');
  });

  it('auto-decrements page when the last item on page > 0 has already been processed', async () => {
    const p1Item = buildProvider('prov-p1', 'Gara Trang 1');
    const getSpy = vi
      .spyOn(adminApi, 'getPendingProvidersApi')
      .mockImplementation(async (page = 0) => {
        if (page === 1) {
          return {
            content: [],
            page: 1,
            size: 10,
            totalElements: 1,
            totalPages: 1,
            first: false,
            last: true,
          };
        }
        return {
          content: [p1Item],
          page: 0,
          size: 10,
          totalElements: 1,
          totalPages: 1,
          first: true,
          last: true,
        };
      });

    renderPendingPage('/admin/providers?page=1');

    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith(0, 10, expect.anything());
    });
    expect(await screen.findAllByText('Gara Trang 1')).not.toHaveLength(0);
    expect(screen.getByText(/Trang 1 \/ 1 \(1 hồ sơ\)/)).toBeInTheDocument();
  });

  it('guards against double-click approve submissions and reconciles errors', async () => {
    const provider = buildProvider('prov-uuid-2', 'Gara Thành Công');
    const getSpy = vi.spyOn(adminApi, 'getPendingProvidersApi').mockResolvedValue({
      content: [provider],
      page: 0,
      size: 10,
      totalElements: 1,
      totalPages: 1,
      first: true,
      last: true,
    });

    let resolveApprove!: (value: ProviderProfileResponse) => void;
    const approveSpy = vi.spyOn(adminApi, 'approveProviderApi').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveApprove = resolve;
        }),
    );

    renderPendingPage();
    expect(await screen.findAllByText('Gara Thành Công')).not.toHaveLength(0);

    fireEvent.click(screen.getAllByRole('button', { name: 'Xem chi tiết' })[0]);
    const detailDialog = await screen.findByRole('dialog', { name: 'Chi tiết hồ sơ xét duyệt' });
    fireEvent.click(within(detailDialog).getByRole('button', { name: 'Phê duyệt hồ sơ' }));

    const confirmDialog = await screen.findByRole('dialog', { name: 'Xác nhận phê duyệt hồ sơ' });
    const confirmBtn = within(confirmDialog).getByRole('button', { name: 'Xác nhận phê duyệt' });

    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(approveSpy).toHaveBeenCalledTimes(1);
    });

    resolveApprove({ ...provider, approvalStatus: 'APPROVED', isActive: false });
    await waitFor(() => {
      expect(getSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('fetches ephemeral signed URL when provider documents use private bucket paths', async () => {
    const privateProvider: ProviderProfileResponse = {
      ...buildProvider('prov-uuid-private', 'Gara Bảo Mật'),
      idDocumentUrl: 'provider-documents/user-123/cccd.png',
      businessLicenseUrl: 'provider-documents/user-123/gpkd.png',
    };

    vi.spyOn(adminApi, 'getPendingProvidersApi').mockResolvedValue({
      content: [privateProvider],
      page: 0,
      size: 10,
      totalElements: 1,
      totalPages: 1,
      first: true,
      last: true,
    });

    const signedSpy = vi
      .spyOn(adminApi, 'getAdminProviderDocumentSignedUrlApi')
      .mockImplementation(async (_id, docType) => ({
        url: `https://signed.example.test/storage/v1/object/sign/provider-documents/${docType}.png?token=ephemeral`,
        expiresInSeconds: 120,
      }));

    renderPendingPage();
    expect(await screen.findAllByText('Gara Bảo Mật')).not.toHaveLength(0);

    fireEvent.click(screen.getAllByRole('button', { name: 'Xem chi tiết' })[0]);
    const detailDialog = await screen.findByRole('dialog', { name: 'Chi tiết hồ sơ xét duyệt' });

    await waitFor(() => {
      expect(signedSpy).toHaveBeenCalledWith(
        'prov-uuid-private',
        'id-document',
        expect.any(AbortSignal),
      );
      expect(signedSpy).toHaveBeenCalledWith(
        'prov-uuid-private',
        'business-license',
        expect.any(AbortSignal),
      );
    });

    const idImg = await within(detailDialog).findByAltText('CCCD/CMND của Gara Bảo Mật');
    expect(idImg).toHaveAttribute(
      'src',
      'https://signed.example.test/storage/v1/object/sign/provider-documents/id-document.png?token=ephemeral',
    );

    // Simulating an expired signed URL triggering <img> onError auto-refreshes once
    signedSpy.mockResolvedValueOnce({
      url: 'https://signed.example.test/storage/v1/object/sign/provider-documents/id-document.png?token=refreshed',
      expiresInSeconds: 120,
    });
    fireEvent.error(idImg);
    await waitFor(() => {
      const refreshedImg = within(detailDialog).getByAltText('CCCD/CMND của Gara Bảo Mật');
      expect(refreshedImg).toHaveAttribute(
        'src',
        'https://signed.example.test/storage/v1/object/sign/provider-documents/id-document.png?token=refreshed',
      );
    });
  });

  it('never auto-loads external URLs or unverified legacy strings as <img>', async () => {
    const legacyExternalProvider: ProviderProfileResponse = {
      ...buildProvider('prov-uuid-legacy', 'Gara Dữ Liệu Cũ'),
      idDocumentUrl: 'https://evil.example.com/track.png',
      businessLicenseUrl: '1234',
    };

    vi.spyOn(adminApi, 'getPendingProvidersApi').mockResolvedValue({
      content: [legacyExternalProvider],
      page: 0,
      size: 10,
      totalElements: 1,
      totalPages: 1,
      first: true,
      last: true,
    });

    const signedSpy = vi.spyOn(adminApi, 'getAdminProviderDocumentSignedUrlApi');

    renderPendingPage();
    expect(await screen.findAllByText('Gara Dữ Liệu Cũ')).not.toHaveLength(0);

    fireEvent.click(screen.getAllByRole('button', { name: 'Xem chi tiết' })[0]);
    const detailDialog = await screen.findByRole('dialog', { name: 'Chi tiết hồ sơ xét duyệt' });

    expect(signedSpy).not.toHaveBeenCalled();
    expect(within(detailDialog).queryByAltText(/CCCD\/CMND/i)).toBeNull();
    expect(within(detailDialog).queryByAltText(/Giấy phép kinh doanh/i)).toBeNull();
    expect(
      within(detailDialog).getAllByText(/chưa được xác minh qua kho bảo mật/i).length,
    ).toBeGreaterThanOrEqual(2);
  });

  it('does not cascade-decrement out-of-range page while keepPreviousData placeholder is active', async () => {
    const page1Provider = buildProvider('prov-uuid-p1', 'Gara Trang Cuối');
    let resolvePage1!: (value: {
      content: ProviderProfileResponse[];
      page: number;
      size: number;
      totalElements: number;
      totalPages: number;
      first: boolean;
      last: boolean;
    }) => void;

    const page1Promise = new Promise<{
      content: ProviderProfileResponse[];
      page: number;
      size: number;
      totalElements: number;
      totalPages: number;
      first: boolean;
      last: boolean;
    }>((resolve) => {
      resolvePage1 = resolve;
    });

    const requestedPages: number[] = [];
    vi.spyOn(adminApi, 'getPendingProvidersApi').mockImplementation(async (page = 0) => {
      requestedPages.push(page);
      if (page === 5) {
        return {
          content: [],
          page: 5,
          size: 10,
          totalElements: 12,
          totalPages: 2,
          first: false,
          last: true,
        };
      }
      if (page === 1) {
        return await page1Promise;
      }
      return {
        content: [],
        page,
        size: 10,
        totalElements: 12,
        totalPages: 2,
        first: page === 0,
        last: false,
      };
    });

    renderPendingPage('/admin/providers?page=5');

    await waitFor(() => {
      expect(requestedPages).toEqual([5, 1]);
    });

    // Yield a couple microtasks while page 1 is pending placeholderData
    await Promise.resolve();
    await Promise.resolve();
    expect(requestedPages).toEqual([5, 1]);

    resolvePage1({
      content: [page1Provider],
      page: 1,
      size: 10,
      totalElements: 12,
      totalPages: 2,
      first: false,
      last: true,
    });

    expect(await screen.findAllByText('Gara Trang Cuối')).not.toHaveLength(0);
    expect(requestedPages).toEqual([5, 1]);
  });
});
