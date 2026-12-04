import { create } from 'zustand';
import type { MediaType, UploadedMedia } from '@/types/media';

export interface ConfirmedRescueLocation {
  address: string;
  latitude: number;
  longitude: number;
}

export type DraftMediaStatus = 'pending' | 'uploading' | 'uploaded' | 'error';

export interface DraftMediaItem {
  id: string;
  file: File;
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
  clearDraft: () => void;
}

function createDraftItemId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `media-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function revokePreviewUrl(url: string): void {
  if (url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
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
