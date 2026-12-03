import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vehicleApi from '@/features/vehicles/api/vehicleApi';
import { VehiclesPage } from '@/features/vehicles/pages/VehiclesPage';
import { useAuthStore } from '@/stores/authStore';
import type { Vehicle } from '@/types/vehicle';

function renderVehicles() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <VehiclesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('VehiclesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().setSession('tok-1', {
      id: 'u-1',
      fullName: 'Customer',
      email: 'c@motofix.test',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });
  });

  it('shows empty state, validates required fields, adds, edits (clearing plate), and deletes with confirmation', async () => {
    const user = userEvent.setup();
    let store: Vehicle[] = [];

    vi.spyOn(vehicleApi, 'getMyVehiclesApi').mockImplementation(async () => [...store]);
    const createSpy = vi.spyOn(vehicleApi, 'createVehicleApi').mockImplementation(async (req) => {
      const created: Vehicle = {
        id: 'v-1',
        brand: req.brand,
        model: req.model,
        licensePlate: req.licensePlate ?? null,
        createdAt: '2026-01-01T00:00:00',
        updatedAt: '2026-01-01T00:00:00',
      };
      store = [created, ...store];
      return created;
    });
    const updateSpy = vi
      .spyOn(vehicleApi, 'updateVehicleApi')
      .mockImplementation(async (id, req) => {
        const updated: Vehicle = {
          id,
          brand: req.brand ?? 'Honda',
          model: req.model ?? 'SH Mode',
          licensePlate: req.licensePlate ? req.licensePlate : null,
          createdAt: '2026-01-01T00:00:00',
          updatedAt: '2026-01-02T00:00:00',
        };
        store = store.map((v) => (v.id === id ? updated : v));
        return updated;
      });
    const deleteSpy = vi.spyOn(vehicleApi, 'deleteVehicleApi').mockImplementation(async (id) => {
      store = store.filter((v) => v.id !== id);
      return { message: 'Vehicle deleted successfully' };
    });

    renderVehicles();

    expect(await screen.findByText('Bạn chưa lưu xe nào')).toBeInTheDocument();

    // Validation
    await user.click(screen.getByRole('button', { name: 'Thêm xe' }));
    expect(await screen.findByText('Vui lòng nhập hãng xe')).toBeInTheDocument();
    expect(await screen.findByText('Vui lòng nhập dòng xe')).toBeInTheDocument();

    // Add vehicle
    await user.type(screen.getByLabelText(/Hãng xe/i), 'Honda');
    await user.type(screen.getByLabelText(/Dòng xe/i), 'Vision');
    await user.type(screen.getByLabelText(/Biển số/i), '59X2-123.45');
    await user.click(screen.getByRole('button', { name: 'Thêm xe' }));

    expect(await screen.findByText('Honda Vision')).toBeInTheDocument();
    expect(createSpy).toHaveBeenCalledWith({
      brand: 'Honda',
      model: 'Vision',
      licensePlate: '59X2-123.45',
    });

    // Edit and clear license plate
    await user.click(screen.getByRole('button', { name: 'Sửa xe Honda Vision' }));
    const modelInput = screen.getByLabelText(/Dòng xe/i);
    await user.clear(modelInput);
    await user.type(modelInput, 'SH Mode');
    const plateInput = screen.getByLabelText(/Biển số/i);
    await user.clear(plateInput);
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('v-1', {
        brand: 'Honda',
        model: 'SH Mode',
        licensePlate: '',
      });
    });

    // Cancel delete keeps item
    await user.click(screen.getByRole('button', { name: 'Xóa xe Honda SH Mode' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hủy' }));
    expect(deleteSpy).not.toHaveBeenCalled();

    // Confirm delete removes item
    await user.click(screen.getByRole('button', { name: 'Xóa xe Honda SH Mode' }));
    await user.click(screen.getByRole('button', { name: 'Xóa xe' }));
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('v-1');
    });
  });
});
