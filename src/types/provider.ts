import type { UploadedMedia } from './media';
import type { ActiveBooking, OfferStatus } from './booking';

export type ProviderApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface ProviderProfileRequest {
  businessName: string;
  idDocumentUrl: string;
  businessLicenseUrl?: string | null;
  address?: string | null;
  baseLat: number;
  baseLng: number;
  serviceRadiusKm?: number | null;
}

export interface ProviderProfileResponse {
  id: string;
  businessName: string | null;
  idDocumentUrl: string | null;
  businessLicenseUrl: string | null;
  address: string | null;
  baseLat: number | null;
  baseLng: number | null;
  serviceRadiusKm: number | null;
  approvalStatus: ProviderApprovalStatus;
  rejectionReason: string | null;
  isActive: boolean;
  ratingAvg: number | null;
  ratingCount: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface PublicProviderProfileResponse {
  id: string;
  businessName: string | null;
  address: string | null;
  baseLat: number | null;
  baseLng: number | null;
  serviceRadiusKm: number | null;
  ratingAvg: number | null;
  ratingCount: number;
}

export interface ProviderRevenueResponse {
  date: string;
  totalRevenue: number;
  totalBookings: number;
  bookings: ActiveBooking[];
}

export interface UpdateProviderLocationRequest {
  latitude: number;
  longitude: number;
  accuracyM: number;
  heading: number | null;
  speedMps: number | null;
  recordedAt: string;
}

export interface ProviderLocationResponse {
  providerId: string;
  latitude: number;
  longitude: number;
  accuracyM: number;
  heading: number | null;
  speedMps: number | null;
  recordedAt: string;
  updatedAt: string;
  stale: boolean;
  updated: boolean;
}

export interface IncomingOffer {
  offerId: string;
  bookingId: string;
  status: OfferStatus;
  problemDescription: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  vehicleBrand: string | null;
  vehicleModel: string | null;
  vehicleLicensePlate: string | null;
  media: UploadedMedia[] | null;
  distanceM: number | null;
  routeDurationSeconds: number | null;
  sentAt: string | null;
  expiresAt: string | null;
  estimatedMin: number | null;
  estimatedMax: number | null;
  estimatedArrivalMinutes: number | null;
  note: string | null;
  customerName?: string | null;
  customerAvatarUrl?: string | null;
}

export interface AcceptOfferRequest {
  estimatedMin: number;
  estimatedMax: number;
  estimatedArrivalMinutes: number;
  note?: string | null;
}

export interface DeclineOfferRequest {
  note?: string | null;
}

export interface OfferResultResponse {
  offerId: string;
  bookingId: string;
  status: OfferStatus;
  estimatedMin: number | null;
  estimatedMax: number | null;
  estimatedArrivalMinutes: number | null;
  note: string | null;
  customerName?: string | null;
  customerAvatarUrl?: string | null;
}

export interface ProviderOfferSyncEvent {
  eventId?: string;
  eventType: string;
  bookingId?: string | null;
  offerId?: string | null;
  status?: string | null;
  message?: string | null;
  data?: unknown;
  snapshotUrl?: string | null;
}
