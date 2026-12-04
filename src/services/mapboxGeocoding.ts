import { getMapboxPublicToken } from '@/config/mapbox';

export interface GeocodingResult {
  id: string;
  address: string;
  placeName: string;
  context: string;
  latitude: number;
  longitude: number;
}

export class MapboxGeocodingError extends Error {
  readonly code: 'MISSING_TOKEN' | 'INVALID_COORDINATES' | 'NETWORK' | 'API_ERROR';

  constructor(
    message: string,
    code: 'MISSING_TOKEN' | 'INVALID_COORDINATES' | 'NETWORK' | 'API_ERROR',
  ) {
    super(message);
    this.name = 'MapboxGeocodingError';
    this.code = code;
  }
}

export function isValidCoordinate(latitude: unknown, longitude: unknown): boolean {
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

interface RawGeocodeFeature {
  id?: string;
  geometry?: {
    coordinates?: [number, number];
  };
  properties?: {
    mapbox_id?: string;
    name?: string;
    name_preferred?: string;
    full_address?: string;
    place_formatted?: string;
  };
}

interface RawGeocodeResponse {
  features?: RawGeocodeFeature[];
}

function parseFeatures(data: RawGeocodeResponse): GeocodingResult[] {
  if (!Array.isArray(data.features)) return [];

  const results: GeocodingResult[] = [];
  for (const feature of data.features) {
    const coords = feature.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const [longitude, latitude] = coords;
    if (!isValidCoordinate(latitude, longitude)) continue;

    const props = feature.properties ?? {};
    const placeName = props.name_preferred || props.name || props.full_address || '';
    const context = props.place_formatted || '';
    const address = props.full_address || [placeName, context].filter(Boolean).join(', ');
    if (!address.trim()) continue;

    results.push({
      id: props.mapbox_id || feature.id || `${latitude},${longitude}`,
      address: address.trim(),
      placeName: placeName.trim() || address.trim(),
      context: context.trim(),
      latitude,
      longitude,
    });
  }
  return results;
}

async function fetchGeocode(url: string, signal?: AbortSignal): Promise<GeocodingResult[]> {
  let response: Response;
  try {
    response = await fetch(url, { signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new MapboxGeocodingError(
      'Không thể kết nối dịch vụ tìm kiếm địa chỉ Mapbox. Vui lòng kiểm tra mạng.',
      'NETWORK',
    );
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new MapboxGeocodingError(
        'Public token Mapbox không hợp lệ hoặc bị giới hạn quyền truy cập.',
        'MISSING_TOKEN',
      );
    }
    if (response.status === 429) {
      throw new MapboxGeocodingError(
        'Tài khoản Mapbox đã vượt giới hạn hoặc chưa kích hoạt Permanent Geocoding.',
        'API_ERROR',
      );
    }
    throw new MapboxGeocodingError(
      'Dịch vụ bản đồ tạm thời gặp sự cố. Vui lòng thử lại sau.',
      'API_ERROR',
    );
  }

  const data = (await response.json()) as RawGeocodeResponse;
  return parseFeatures(data);
}

export interface ForwardGeocodeOptions {
  signal?: AbortSignal;
  proximity?: { latitude: number; longitude: number } | null;
  limit?: number;
  permanent?: boolean;
}

export async function forwardGeocode(
  query: string,
  options: ForwardGeocodeOptions = {},
): Promise<GeocodingResult[]> {
  const token = getMapboxPublicToken();
  if (!token) {
    throw new MapboxGeocodingError(
      'Chưa cấu hình VITE_MAPBOX_ACCESS_TOKEN (public token pk.*) cho tìm kiếm bản đồ.',
      'MISSING_TOKEN',
    );
  }

  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return [];
  }

  const params = new URLSearchParams({
    q: trimmed,
    country: 'vn',
    language: 'vi',
    limit: String(options.limit ?? 6),
    permanent: options.permanent ? 'true' : 'false',
    access_token: token,
  });

  if (
    options.proximity &&
    isValidCoordinate(options.proximity.latitude, options.proximity.longitude)
  ) {
    params.set('proximity', `${options.proximity.longitude},${options.proximity.latitude}`);
  }

  return fetchGeocode(
    `https://api.mapbox.com/search/geocode/v6/forward?${params.toString()}`,
    options.signal,
  );
}

export async function reverseGeocode(
  latitude: number,
  longitude: number,
  options: { signal?: AbortSignal; permanent?: boolean } = {},
): Promise<GeocodingResult | null> {
  if (!isValidCoordinate(latitude, longitude)) {
    throw new MapboxGeocodingError('Tọa độ vị trí không hợp lệ.', 'INVALID_COORDINATES');
  }

  const token = getMapboxPublicToken();
  if (!token) {
    throw new MapboxGeocodingError(
      'Chưa cấu hình VITE_MAPBOX_ACCESS_TOKEN (public token pk.*) cho tra cứu địa chỉ.',
      'MISSING_TOKEN',
    );
  }

  const params = new URLSearchParams({
    longitude: String(longitude),
    latitude: String(latitude),
    country: 'vn',
    language: 'vi',
    limit: '1',
    permanent: options.permanent ? 'true' : 'false',
    access_token: token,
  });

  const results = await fetchGeocode(
    `https://api.mapbox.com/search/geocode/v6/reverse?${params.toString()}`,
    options.signal,
  );
  return results[0] ?? null;
}
