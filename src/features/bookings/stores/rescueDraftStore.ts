import { create } from 'zustand';
import { isValidCoordinate } from '@/services/mapboxGeocoding';
import type { ActiveBooking } from '@/types/booking';
import type { MediaType, UploadedMedia } from '@/types/media';

export interface ConfirmedRescueLocation {
  address: string;
  latitude: number;
  longitude: number;
}

export type DraftMediaStatus = 'pending' | 'uploading' | 'uploaded' | 'error';

export interface DraftMediaItem {
  id: string;
  file?: File;
  label: string;
  mediaType: MediaType;
  previewUrl: string;
  status: DraftMediaStatus;
  progress: number;
  uploaded?: UploadedMedia;
  error?: string;
}

interface RescueDraftState {
  confirmedLocation: ConfirmedRescueLocation | null;
  selectedVehicleId: string;
  vehicleBrand: string;
  vehicleModel: string;
  vehicleLicensePlate: string;
  problemDescription: string;
  mediaItems: DraftMediaItem[];

  setConfirmedLocation: (location: ConfirmedRescueLocation | null) => void;
  setVehicleFields: (fields: {
    selectedVehicleId?: string;
    vehicleBrand?: string;
    vehicleModel?: string;
    vehicleLicensePlate?: string;
  }) => void;
  setProblemDescription: (description: string) => void;
  addMediaItems: (items: Array<{ file: File; mediaType: MediaType }>) => void;
  updateMediaItem: (
    id: string,
    patch: Partial<Pick<DraftMediaItem, 'status' | 'progress' | 'uploaded' | 'error'>>,
  ) => void;
  removeMediaItem: (id: string) => void;
  prefillFromCancelledBooking: (
    booking: Pick<
      ActiveBooking,
      | 'address'
      | 'latitude'
      | 'longitude'
      | 'vehicleBrand'
      | 'vehicleModel'
      | 'vehicleLicensePlate'
      | 'problemDescription'
      | 'media'
    >,
  ) => void;
  clearDraft: () => void;
}

function createDraftItemId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `media-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function revokePreviewUrl(url: string): void {
  if (url && url.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore environments without Object URL support
    }
  }
}

export const useRescueDraftStore = create<RescueDraftState>()((set, get) => ({
  confirmedLocation: null,
  selectedVehicleId: '',
  vehicleBrand: '',
  vehicleModel: '',
  vehicleLicensePlate: '',
  problemDescription: '',
  mediaItems: [],

  setConfirmedLocation: (confirmedLocation) => set({ confirmedLocation }),

  setVehicleFields: (fields) =>
    set((state) => ({
      selectedVehicleId: fields.selectedVehicleId ?? state.selectedVehicleId,
      vehicleBrand: fields.vehicleBrand ?? state.vehicleBrand,
      vehicleModel: fields.vehicleModel ?? state.vehicleModel,
      vehicleLicensePlate: fields.vehicleLicensePlate ?? state.vehicleLicensePlate,
    })),

  setProblemDescription: (problemDescription) => set({ problemDescription }),

  addMediaItems: (entries) => {
    const newItems: DraftMediaItem[] = entries.map(({ file, mediaType }) => ({
      id: createDraftItemId(),
      file,
      label: file.name,
      mediaType,
      previewUrl:
        typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
          ? URL.createObjectURL(file)
          : '',
      status: 'pending',
      progress: 0,
    }));
    set((state) => ({
      mediaItems: [...state.mediaItems, ...newItems],
    }));
  },

  updateMediaItem: (id, patch) =>
    set((state) => ({
      mediaItems: state.mediaItems.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    })),

  removeMediaItem: (id) => {
    const existing = get().mediaItems.find((item) => item.id === id);
    if (existing) {
      revokePreviewUrl(existing.previewUrl);
    }
    set((state) => ({
      mediaItems: state.mediaItems.filter((item) => item.id !== id),
    }));
  },

  prefillFromCancelledBooking: (booking) => {
    for (const item of get().mediaItems) {
      revokePreviewUrl(item.previewUrl);
    }

    const trimmedAddress = booking.address?.trim() ?? '';
    const hasValidLocation =
      Boolean(trimmedAddress) &&
      typeof booking.latitude === 'number' &&
      typeof booking.longitude === 'number' &&
      isValidCoordinate(booking.latitude, booking.longitude);

    const prefilledMedia: DraftMediaItem[] = (booking.media ?? [])
      .filter((m): m is UploadedMedia => Boolean(m?.url && m?.type))
      .map((m, idx) => ({
        id: createDraftItemId(),
        label:
          m.type === 'VIDEO'
            ? `Video đính kèm từ đơn trước (${idx + 1})`
            : `Ảnh đính kèm từ đơn trước (${idx + 1})`,
        mediaType: m.type,
        previewUrl: m.url,
        status: 'uploaded',
        progress: 100,
        uploaded: { url: m.url, type: m.type },
      }));

    set({
      confirmedLocation: hasValidLocation
        ? {
            address: trimmedAddress,
            latitude: booking.latitude,
            longitude: booking.longitude,
          }
        : null,
      selectedVehicleId: '',
      vehicleBrand: booking.vehicleBrand?.trim() ?? '',
      vehicleModel: booking.vehicleModel?.trim() ?? '',
      vehicleLicensePlate: booking.vehicleLicensePlate?.trim() ?? '',
      problemDescription: booking.problemDescription?.trim() ?? '',
      mediaItems: prefilledMedia,
    });
  },

  clearDraft: () => {
    for (const item of get().mediaItems) {
      revokePreviewUrl(item.previewUrl);
    }
    set({
      confirmedLocation: null,
      selectedVehicleId: '',
      vehicleBrand: '',
      vehicleModel: '',
      vehicleLicensePlate: '',
      problemDescription: '',
      mediaItems: [],
    });
  },
}));
