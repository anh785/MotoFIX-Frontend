import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { Compass, LocateFixed, MapPinOff, Maximize2, Minus, Plus } from 'lucide-react';
import { getMapboxPublicToken } from '@/config/mapbox';
import { isValidCoordinate } from '@/services/mapboxGeocoding';
import type { RouteGeometry } from '@/types/booking';
import { cn } from '@/utils/cn';
import type { MapCoordinate } from './MotoFixMap';
import styles from './MotoFixRouteMap.module.css';

const ROUTE_SOURCE_ID = 'motofix-active-route-src';
const ROUTE_LINE_LAYER_ID = 'motofix-active-route-line';

export interface MotoFixRouteMapProps {
  destination: MapCoordinate;
  providerPosition?: MapCoordinate | null;
  routeGeometry?: RouteGeometry | Record<string, unknown> | string | null;
  lineColor?: string;
  className?: string;
}

function normalizeLineString(
  raw: RouteGeometry | Record<string, unknown> | string | null | undefined,
): RouteGeometry | null {
  if (!raw) return null;
  let value: unknown = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object') return null;

  const obj = value as Record<string, unknown>;
  if (obj.type === 'Feature' && obj.geometry && typeof obj.geometry === 'object') {
    return normalizeLineString(obj.geometry as Record<string, unknown>);
  }
  if (obj.type === 'LineString' && Array.isArray(obj.coordinates)) {
    const coords = obj.coordinates.filter(
      (pt): pt is [number, number] =>
        Array.isArray(pt) &&
        pt.length >= 2 &&
        typeof pt[0] === 'number' &&
        typeof pt[1] === 'number' &&
        Number.isFinite(pt[0]) &&
        Number.isFinite(pt[1]),
    );
    if (coords.length >= 2) {
      return { type: 'LineString', coordinates: coords };
    }
  }
  return null;
}

export function MotoFixRouteMap({
  destination,
  providerPosition = null,
  routeGeometry = null,
  lineColor = '#1976D2',
  className,
}: MotoFixRouteMapProps) {
  const token = getMapboxPublicToken();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const destMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const providerMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const prevProviderPosRef = useRef<MapCoordinate | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const hasFittedInitialBoundsRef = useRef(false);

  const [followProvider, setFollowProvider] = useState(true);
  const followProviderRef = useRef(followProvider);
  followProviderRef.current = followProvider;

  const [mapError, setMapError] = useState<string | null>(null);

  const parsedGeometry = useMemo(() => normalizeLineString(routeGeometry), [routeGeometry]);

  const fitMapBounds = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;

    const bounds = new mapboxgl.LngLatBounds();
    let pointCount = 0;

    if (isValidCoordinate(destination.latitude, destination.longitude)) {
      bounds.extend([destination.longitude, destination.latitude]);
      pointCount += 1;
    }

    if (
      providerPosition &&
      isValidCoordinate(providerPosition.latitude, providerPosition.longitude)
    ) {
      bounds.extend([providerPosition.longitude, providerPosition.latitude]);
      pointCount += 1;
    }

    if (parsedGeometry) {
      for (const coord of parsedGeometry.coordinates) {
        bounds.extend(coord);
        pointCount += 1;
      }
    }

    if (pointCount >= 2) {
      map.fitBounds(bounds, {
        padding: { top: 64, right: 64, bottom: 52, left: 48 },
        maxZoom: 16,
        duration: 500,
      });
    } else if (isValidCoordinate(destination.latitude, destination.longitude)) {
      map.easeTo({
        center: [destination.longitude, destination.latitude],
        zoom: 15,
        duration: 450,
      });
    }
  }, [destination.latitude, destination.longitude, providerPosition, parsedGeometry]);

  useEffect(() => {
    const container = containerRef.current;
    if (!token || !container) return;

    mapboxgl.accessToken = token;

    let map: mapboxgl.Map;
    try {
      const center: [number, number] = isValidCoordinate(
        destination.latitude,
        destination.longitude,
      )
        ? [destination.longitude, destination.latitude]
        : [106.7009, 10.7769];

      map = new mapboxgl.Map({
        container,
        style: 'mapbox://styles/mapbox/streets-v12',
        center,
        zoom: 14,
        attributionControl: true,
      });
    } catch {
      setMapError('Không thể khởi tạo bản đồ Mapbox trên trình duyệt này.');
      return;
    }

    mapRef.current = map;

    const handleUserPan = () => {
      if (followProviderRef.current) {
        setFollowProvider(false);
      }
    };
    const handleStyleError = () => {
      setMapError('Không thể tải dữ liệu bản đồ Mapbox.');
    };

    map.on('dragstart', handleUserPan);
    map.on('error', handleStyleError);

    return () => {
      if (animFrameRef.current != null) {
        cancelAnimationFrame(animFrameRef.current);
      }
      map.off('dragstart', handleUserPan);
      map.off('error', handleStyleError);
      destMarkerRef.current?.remove();
      destMarkerRef.current = null;
      providerMarkerRef.current?.remove();
      providerMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
      hasFittedInitialBoundsRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // Keep rescue destination pin synchronized
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isValidCoordinate(destination.latitude, destination.longitude)) return;

    const lngLat: [number, number] = [destination.longitude, destination.latitude];
    if (!destMarkerRef.current) {
      destMarkerRef.current = new mapboxgl.Marker({ color: '#E53935' })
        .setLngLat(lngLat)
        .addTo(map);
    } else {
      destMarkerRef.current.setLngLat(lngLat);
    }

    if (!hasFittedInitialBoundsRef.current) {
      hasFittedInitialBoundsRef.current = true;
      fitMapBounds();
    }
  }, [destination.latitude, destination.longitude, fitMapBounds]);

  // Update provider live marker independently with real GPS samples (smoothly interpolated only between real fixes)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (
      !providerPosition ||
      !isValidCoordinate(providerPosition.latitude, providerPosition.longitude)
    ) {
      providerMarkerRef.current?.remove();
      providerMarkerRef.current = null;
      prevProviderPosRef.current = null;
      return;
    }

    const nextLngLat: [number, number] = [providerPosition.longitude, providerPosition.latitude];
    const prevPos = prevProviderPosRef.current;

    if (!providerMarkerRef.current) {
      providerMarkerRef.current = new mapboxgl.Marker({ color: '#1976D2' })
        .setLngLat(nextLngLat)
        .addTo(map);
      prevProviderPosRef.current = providerPosition;
      fitMapBounds();
      return;
    }

    if (
      prevPos &&
      (prevPos.latitude !== providerPosition.latitude ||
        prevPos.longitude !== providerPosition.longitude)
    ) {
      if (animFrameRef.current != null) {
        cancelAnimationFrame(animFrameRef.current);
      }
      const startLng = prevPos.longitude;
      const startLat = prevPos.latitude;
      const endLng = providerPosition.longitude;
      const endLat = providerPosition.latitude;
      const startTime = performance.now();
      const durationMs = 600;

      const tick = (now: number) => {
        const t = Math.min(1, (now - startTime) / durationMs);
        const eased = 1 - (1 - t) * (1 - t);
        const curLng = startLng + (endLng - startLng) * eased;
        const curLat = startLat + (endLat - startLat) * eased;
        providerMarkerRef.current?.setLngLat([curLng, curLat]);
        if (t < 1) {
          animFrameRef.current = requestAnimationFrame(tick);
        } else {
          animFrameRef.current = null;
        }
      };
      animFrameRef.current = requestAnimationFrame(tick);
      prevProviderPosRef.current = providerPosition;

      if (followProviderRef.current) {
        map.easeTo({ center: nextLngLat, duration: 500 });
      }
    }
  }, [providerPosition, fitMapBounds]);

  // Render Backend Mapbox Directions GeoJSON route (never draws straight-line fake fallback)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const applyRouteLayer = () => {
      if (!map.isStyleLoaded()) return;

      if (!parsedGeometry) {
        if (map.getLayer(ROUTE_LINE_LAYER_ID)) map.removeLayer(ROUTE_LINE_LAYER_ID);
        if (map.getSource(ROUTE_SOURCE_ID)) map.removeSource(ROUTE_SOURCE_ID);
        return;
      }

      const featureData = {
        type: 'Feature' as const,
        properties: {},
        geometry: parsedGeometry,
      };

      const existingSource = map.getSource(ROUTE_SOURCE_ID) as mapboxgl.GeoJSONSource | undefined;
      if (existingSource) {
        existingSource.setData(featureData);
      } else {
        map.addSource(ROUTE_SOURCE_ID, {
          type: 'geojson',
          data: featureData,
        });
        map.addLayer({
          id: ROUTE_LINE_LAYER_ID,
          type: 'line',
          source: ROUTE_SOURCE_ID,
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': lineColor,
            'line-width': 5,
            'line-opacity': 0.88,
          },
        });
      }

      fitMapBounds();
    };

    if (map.isStyleLoaded()) {
      applyRouteLayer();
      return;
    }

    map.once('load', applyRouteLayer);
    return () => {
      map.off('load', applyRouteLayer);
    };
  }, [parsedGeometry, lineColor, fitMapBounds]);

  if (!token || mapError) {
    return (
      <div className={cn(styles.wrapper, styles.unavailable, className)} role="status">
        <div className={styles.unavailableBox}>
          <MapPinOff size={28} aria-hidden="true" />
          <strong className={styles.unavailableTitle}>Bản đồ tuyến đường chưa khả dụng</strong>
          <p className={styles.unavailableText}>
            {mapError ??
              'Chưa cấu hình VITE_MAPBOX_ACCESS_TOKEN (public token pk.*) trong môi trường chạy Frontend.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={cn(styles.wrapper, className)}>
      <div ref={containerRef} className={styles.canvas} />

      <div className={styles.legendBar}>
        <span className={styles.legendItem}>
          <span className={styles.dotRescue} aria-hidden="true" />
          Điểm cứu hộ
        </span>
        {providerPosition && (
          <span className={styles.legendItem}>
            <span className={styles.dotProvider} aria-hidden="true" />
            Vị trí thợ
          </span>
        )}
      </div>

      <div className={styles.controls}>
        {providerPosition && (
          <button
            type="button"
            className={cn(styles.ctrlBtn, followProvider && styles.ctrlBtnActive)}
            onClick={() => {
              const next = !followProvider;
              setFollowProvider(next);
              if (next) {
                mapRef.current?.easeTo({
                  center: [providerPosition.longitude, providerPosition.latitude],
                  duration: 450,
                });
              }
            }}
            aria-pressed={followProvider}
            title="Theo dõi vị trí thợ"
          >
            <Compass size={15} aria-hidden="true" />
            <span>Theo dõi</span>
          </button>
        )}

        <button
          type="button"
          className={styles.ctrlBtn}
          onClick={() => {
            setFollowProvider(false);
            fitMapBounds();
          }}
          aria-label="Căn lại bản đồ"
          title="Căn lại bản đồ"
        >
          <Maximize2 size={15} aria-hidden="true" />
          <span>Căn lại</span>
        </button>

        {providerPosition && (
          <button
            type="button"
            className={styles.ctrlBtn}
            onClick={() => {
              setFollowProvider(true);
              mapRef.current?.easeTo({
                center: [providerPosition.longitude, providerPosition.latitude],
                zoom: 15.5,
                duration: 450,
              });
            }}
            aria-label="Tới vị trí thợ"
            title="Tới vị trí thợ"
          >
            <LocateFixed size={15} aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          className={styles.ctrlBtn}
          onClick={() => mapRef.current?.zoomIn()}
          aria-label="Phóng to bản đồ"
          title="Phóng to"
        >
          <Plus size={15} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={styles.ctrlBtn}
          onClick={() => mapRef.current?.zoomOut()}
          aria-label="Thu nhỏ bản đồ"
          title="Thu nhỏ"
        >
          <Minus size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
