import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, LocateFixed, MapPin, Search } from 'lucide-react';
import { Navigate, useNavigate } from 'react-router-dom';
import { normalizeApiError } from '@/api/errorHandler';
import { MotoFixMap, type MapCoordinate } from '@/components/map/MotoFixMap';
import { Button, Card, ErrorState, Skeleton } from '@/components/ui';
import { isMapboxPermanentGeocodingEnabled } from '@/config/mapbox';
import { analytics } from '@/services/analytics';
import { useActiveBooking } from '@/features/bookings/hooks/useActiveBooking';
import { useRescueDraftStore } from '@/features/bookings/stores/rescueDraftStore';
import { FlowLayout } from '@/layouts/FlowLayout';
import {
  forwardGeocode,
  isValidCoordinate,
  MapboxGeocodingError,
  reverseGeocode,
  type GeocodingResult,
} from '@/services/mapboxGeocoding';
import styles from './RescueLocationPage.module.css';

export function RescueLocationPage() {
  const navigate = useNavigate();
  const {
    data: activeBooking,
    isLoading: checkingActive,
    isError,
    error,
    refetch,
  } = useActiveBooking();

  const savedConfirmed = useRescueDraftStore((state) => state.confirmedLocation);
  const saveConfirmedLocation = useRescueDraftStore((state) => state.setConfirmedLocation);

  const [query, setQuery] = useState(savedConfirmed?.address ?? '');
  const [markerCoord, setMarkerCoord] = useState<MapCoordinate | null>(
    savedConfirmed
      ? { latitude: savedConfirmed.latitude, longitude: savedConfirmed.longitude }
      : null,
  );
  const [confirmed, setConfirmed] = useState(savedConfirmed);

  const [searching, setSearching] = useState(false);
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);

  const [results, setResults] = useState<GeocodingResult[]>([]);
  const [emptySearch, setEmptySearch] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const requestSeqRef = useRef(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const beginRequest = () => {
    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;
    requestSeqRef.current += 1;
    return { seq: requestSeqRef.current, signal: controller.signal };
  };

  useEffect(() => {
    return () => {
      activeAbortRef.current?.abort();
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  if (checkingActive) {
    return (
      <FlowLayout title="Chọn vị trí cứu hộ" backTo="/customer" backLabel="Về trang chủ">
        <div className={styles.wrap}>
          <Card padding="lg">
            <Skeleton height={22} width="40%" />
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Skeleton height={320} width="100%" />
              <Skeleton height={44} width="100%" />
            </div>
          </Card>
        </div>
      </FlowLayout>
    );
  }

  if (isError) {
    return (
      <FlowLayout title="Chọn vị trí cứu hộ" backTo="/customer" backLabel="Về trang chủ">
        <div className={styles.wrap}>
          <Card padding="lg">
            <ErrorState
              title="Không thể kiểm tra đơn cứu hộ hiện tại"
              description={normalizeApiError(error).message}
              onRetry={() => void refetch()}
            />
          </Card>
        </div>
      </FlowLayout>
    );
  }

  if (activeBooking) {
    const target =
      activeBooking.status === 'SEARCHING'
        ? `/customer/bookings/${activeBooking.id}`
        : '/customer/bookings';
    return <Navigate to={target} replace />;
  }

  const runForwardSearch = async (searchText: string) => {
    const trimmed = searchText.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setEmptySearch(false);
      setSearching(false);
      return;
    }

    const { seq, signal } = beginRequest();
    setSearching(true);
    setLocationError(null);
    setEmptySearch(false);

    try {
      const found = await forwardGeocode(trimmed, {
        signal,
        proximity: markerCoord,
      });
      if (seq !== requestSeqRef.current) return;
      setResults(found);
      setEmptySearch(found.length === 0);
      analytics.trackSearch({
        searchType: 'location',
        resultsCount: found.length,
        hasResults: found.length > 0,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (seq !== requestSeqRef.current) return;
      setResults([]);
      setEmptySearch(false);
      if (err instanceof MapboxGeocodingError) {
        setLocationError(err.message);
      } else {
        setLocationError('Không thể tìm kiếm địa chỉ lúc này. Vui lòng thử lại.');
      }
    } finally {
      if (seq === requestSeqRef.current) {
        setSearching(false);
      }
    }
  };

  const handleQueryChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextValue = event.target.value;
    setQuery(nextValue);
    // Clear prior confirmation whenever user edits address text so address and coordinates cannot drift.
    setConfirmed(null);
    saveConfirmedLocation(null);
    setLocationError(null);
    setEmptySearch(false);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    if (nextValue.trim().length < 2) {
      activeAbortRef.current?.abort();
      requestSeqRef.current += 1;
      setSearching(false);
      setResults([]);
      return;
    }

    debounceTimerRef.current = setTimeout(() => {
      void runForwardSearch(nextValue);
    }, 350);
  };

  const handleSelectResult = (item: GeocodingResult) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    activeAbortRef.current?.abort();
    requestSeqRef.current += 1;
    setSearching(false);
    setResolvingAddress(false);

    const nextConfirmed = {
      address: item.address,
      latitude: item.latitude,
      longitude: item.longitude,
    };
    setQuery(item.address);
    setMarkerCoord({ latitude: item.latitude, longitude: item.longitude });
    setConfirmed(nextConfirmed);
    saveConfirmedLocation(nextConfirmed);
    setResults([]);
    setEmptySearch(false);
    setLocationError(null);
  };

  const resolveCoordinateAddress = async (coord: MapCoordinate) => {
    if (!isValidCoordinate(coord.latitude, coord.longitude)) {
      setLocationError('Tọa độ không hợp lệ.');
      return;
    }

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    const { seq, signal } = beginRequest();
    setConfirmed(null);
    saveConfirmedLocation(null);
    setMarkerCoord(coord);
    setResults([]);
    setEmptySearch(false);
    setLocationError(null);
    setResolvingAddress(true);

    try {
      const resolved = await reverseGeocode(coord.latitude, coord.longitude, {
        signal,
        permanent: isMapboxPermanentGeocodingEnabled(),
      });
      if (seq !== requestSeqRef.current) return;

      if (!resolved) {
        setLocationError(
          'Không thể tra cứu địa chỉ tại tọa độ này. Vui lòng chọn điểm khác hoặc tìm kiếm địa chỉ.',
        );
        return;
      }

      const nextConfirmed = {
        address: resolved.address,
        latitude: coord.latitude,
        longitude: coord.longitude,
      };
      setQuery(resolved.address);
      setConfirmed(nextConfirmed);
      saveConfirmedLocation(nextConfirmed);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (seq !== requestSeqRef.current) return;
      setLocationError(
        err instanceof MapboxGeocodingError
          ? err.message
          : 'Không thể tra cứu địa chỉ tại điểm đã chọn. Vui lòng thử lại.',
      );
    } finally {
      if (seq === requestSeqRef.current) {
        setResolvingAddress(false);
      }
    }
  };

  const handleUseGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationError('Trình duyệt của bạn không hỗ trợ định vị GPS. Vui lòng nhập địa chỉ.');
      return;
    }

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    activeAbortRef.current?.abort();
    const gpsSeq = requestSeqRef.current + 1;
    requestSeqRef.current = gpsSeq;

    setConfirmed(null);
    saveConfirmedLocation(null);
    setResults([]);
    setEmptySearch(false);
    setLocationError(null);
    setGpsLoading(true);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (gpsSeq !== requestSeqRef.current) return;
        setGpsLoading(false);
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        if (!isValidCoordinate(lat, lng)) {
          setLocationError('Tọa độ GPS nhận được không hợp lệ.');
          return;
        }
        void resolveCoordinateAddress({ latitude: lat, longitude: lng });
      },
      (geoErr) => {
        if (gpsSeq !== requestSeqRef.current) return;
        setGpsLoading(false);
        switch (geoErr.code) {
          case geoErr.PERMISSION_DENIED:
            setLocationError(
              'Bạn đã từ chối quyền truy cập GPS. Bạn vẫn có thể nhập địa chỉ để tìm kiếm thủ công.',
            );
            break;
          case geoErr.TIMEOUT:
            setLocationError('Hết thời gian chờ tín hiệu GPS. Vui lòng thử lại hoặc nhập địa chỉ.');
            break;
          default:
            setLocationError('Không thể lấy vị trí GPS hiện tại. Vui lòng nhập địa chỉ để tìm.');
            break;
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10_000,
        maximumAge: 0,
      },
    );
  };

  const handleContinue = () => {
    if (!confirmed || !isValidCoordinate(confirmed.latitude, confirmed.longitude)) return;
    saveConfirmedLocation(confirmed);
    navigate('/customer/rescue/details');
  };

  return (
    <FlowLayout title="Chọn vị trí" backTo="/customer" backLabel="Về trang chủ">
      <div className={styles.wrap}>
        <div className={styles.intro}>
          <span className={styles.eyebrow}>BƯỚC 1 / 2</span>
          <h1 className={styles.title}>Xe đang ở đâu?</h1>
          <p className={styles.subtitle}>
            Lấy vị trí GPS, tìm kiếm địa chỉ hoặc chạm lên bản đồ để xác nhận điểm cứu hộ.
          </p>
        </div>

        <Card padding="md" className={styles.footerCard}>
          <div className={styles.searchBarRow}>
            <div className={styles.inputBox}>
              <Search size={17} className={styles.inputIcon} aria-hidden="true" />
              <input
                id="rescue-address-input"
                type="text"
                className={styles.addressInput}
                value={query}
                onChange={handleQueryChange}
                placeholder="Nhập tên đường, số nhà, phường/xã..."
                aria-label="Địa điểm cứu hộ"
                maxLength={300}
                autoComplete="off"
              />
            </div>

            <Button
              variant="secondary"
              size="md"
              leftIcon={<LocateFixed size={16} />}
              loading={gpsLoading}
              onClick={handleUseGps}
              className={styles.gpsBtn}
            >
              Vị trí hiện tại
            </Button>
          </div>

          {(searching || resolvingAddress) && (
            <p className={styles.statusText}>
              {resolvingAddress
                ? 'Đang xác nhận địa chỉ từ tọa độ đã chọn...'
                : 'Đang tìm kiếm địa chỉ...'}
            </p>
          )}

          {results.length > 0 && (
            <ul className={styles.resultList} role="listbox" aria-label="Kết quả tìm kiếm địa chỉ">
              {results.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={confirmed?.address === item.address}
                    className={styles.resultItem}
                    onClick={() => handleSelectResult(item)}
                  >
                    <MapPin size={16} className={styles.resultIcon} aria-hidden="true" />
                    <span className={styles.resultCopy}>
                      <strong className={styles.resultPrimary}>{item.placeName}</strong>
                      <small className={styles.resultSecondary}>
                        {item.context || item.address}
                      </small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {emptySearch && !searching && (
            <p className={styles.emptyNotice}>
              Không tìm thấy địa chỉ phù hợp. Vui lòng thử từ khóa cụ thể hơn hoặc chạm lên bản đồ.
            </p>
          )}

          {locationError && (
            <div className={styles.errorAlert} role="alert">
              <AlertCircle size={16} className={styles.alertIcon} aria-hidden="true" />
              <span>{locationError}</span>
            </div>
          )}
        </Card>

        <div className={styles.mapFrame}>
          <MotoFixMap
            marker={markerCoord}
            interactiveMarker
            locating={gpsLoading}
            onLocateClick={handleUseGps}
            onSelectCoordinate={(coord) => {
              void resolveCoordinateAddress(coord);
            }}
          />
          <span className={styles.mapTip}>Chạm bản đồ hoặc kéo ghim để chỉnh điểm cứu hộ</span>
        </div>

        <Card padding="md" className={styles.footerCard}>
          {confirmed ? (
            <div className={styles.confirmedBox}>
              <CheckCircle2 size={18} className={styles.confirmedIcon} aria-hidden="true" />
              <div className={styles.confirmedCopy}>
                <strong>Đã xác nhận vị trí cứu hộ</strong>
                <span>{confirmed.address}</span>
                <small>
                  Tọa độ: {confirmed.latitude.toFixed(5)}, {confirmed.longitude.toFixed(5)}
                </small>
              </div>
            </div>
          ) : (
            <p className={styles.unconfirmedHint}>
              Vui lòng chọn một địa chỉ từ danh sách tìm kiếm, dùng GPS hoặc ghim trên bản đồ để xác
              nhận điểm cứu hộ.
            </p>
          )}

          <Button
            size="lg"
            fullWidth
            disabled={!confirmed || resolvingAddress || gpsLoading}
            rightIcon={<ArrowRight size={17} />}
            onClick={handleContinue}
          >
            Tiếp tục
          </Button>
        </Card>
      </div>
    </FlowLayout>
  );
}
