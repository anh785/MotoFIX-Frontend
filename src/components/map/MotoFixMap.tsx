import { useEffect, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { LocateFixed, MapPinOff, Minus, Plus } from 'lucide-react';
import { getMapboxPublicToken } from '@/config/mapbox';
import { isValidCoordinate } from '@/services/mapboxGeocoding';
import { cn } from '@/utils/cn';
import styles from './MotoFixMap.module.css';

// Neutral viewport center used strictly for framing the map before a user picks any point.
const INITIAL_VIEWPORT_CENTER: [number, number] = [106.7009, 10.7769];
const CIRCLE_SOURCE_ID = 'motofix-search-radius-src';
const CIRCLE_FILL_LAYER_ID = 'motofix-search-radius-fill';
const CIRCLE_LINE_LAYER_ID = 'motofix-search-radius-line';

export interface MapCoordinate {
  latitude: number;
  longitude: number;
}

export interface MotoFixMapProps {
  marker?: MapCoordinate | null;
  interactiveMarker?: boolean;
  radiusKm?: number | null;
  zoom?: number;
  className?: string;
  controlsPlacement?: 'top-right' | 'bottom-left';
  onSelectCoordinate?: (coord: MapCoordinate) => void;
  onLocateClick?: () => void;
  locating?: boolean;
}

function resolveTargetZoom(zoom: number, radiusKm: number | null | undefined): number {
  if (radiusKm && radiusKm >= 8) return 11.2;
  if (radiusKm && radiusKm >= 5) return 12.0;
  if (radiusKm && radiusKm >= 2) return 12.8;
  return zoom;
}

interface CircleGeoJsonFeature {
  type: 'Feature';
  properties: Record<string, never>;
  geometry: {
    type: 'Polygon';
    coordinates: [number, number][][];
  };
}

function createCirclePolygon(
  latitude: number,
  longitude: number,
  radiusKm: number,
  steps = 64,
): CircleGeoJsonFeature {
  const coords: [number, number][] = [];
  const earthRadiusKm = 6371;
  const latRad = (latitude * Math.PI) / 180;
  const angularDistance = radiusKm / earthRadiusKm;

  for (let i = 0; i <= steps; i += 1) {
    const bearing = (i * 2 * Math.PI) / steps;
    const destLat = Math.asin(
      Math.sin(latRad) * Math.cos(angularDistance) +
        Math.cos(latRad) * Math.sin(angularDistance) * Math.cos(bearing),
    );
    const destLng =
      ((longitude * Math.PI) / 180 +
        Math.atan2(
          Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(latRad),
          Math.cos(angularDistance) - Math.sin(latRad) * Math.sin(destLat),
        )) *
      (180 / Math.PI);

    coords.push([destLng, (destLat * 180) / Math.PI]);
  }

  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [coords],
    },
  };
}

export function MotoFixMap({
  marker,
  interactiveMarker = false,
  radiusKm = null,
  zoom = 15,
  className,
  controlsPlacement = 'top-right',
  onSelectCoordinate,
  onLocateClick,
  locating = false,
}: MotoFixMapProps) {
  const token = getMapboxPublicToken();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markerRef = useRef<mapboxgl.Marker | null>(null);
  const onSelectRef = useRef(onSelectCoordinate);
  const [mapError, setMapError] = useState<string | null>(null);

  onSelectRef.current = onSelectCoordinate;

  const hasValidMarker = Boolean(marker && isValidCoordinate(marker.latitude, marker.longitude));

  useEffect(() => {
    const container = containerRef.current;
    if (!token || !container) return;

    mapboxgl.accessToken = token;

    let map: mapboxgl.Map;
    try {
      const initialCenter: [number, number] =
        marker && isValidCoordinate(marker.latitude, marker.longitude)
          ? [marker.longitude, marker.latitude]
          : INITIAL_VIEWPORT_CENTER;

      map = new mapboxgl.Map({
        container,
        style: 'mapbox://styles/mapbox/streets-v12',
        center: initialCenter,
        zoom: hasValidMarker ? resolveTargetZoom(zoom, radiusKm) : 12,
        attributionControl: true,
      });
    } catch {
      setMapError('Không thể khởi tạo bản đồ Mapbox trên trình duyệt này.');
      return;
    }

    mapRef.current = map;

    const handleMapClick = (e: mapboxgl.MapMouseEvent) => {
      if (!onSelectRef.current) return;
      const lat = Number(e.lngLat.lat.toFixed(6));
      const lng = Number(e.lngLat.lng.toFixed(6));
      if (isValidCoordinate(lat, lng)) {
        onSelectRef.current({ latitude: lat, longitude: lng });
      }
    };

    const handleStyleError = () => {
      setMapError('Không thể tải dữ liệu bản đồ Mapbox.');
    };

    if (interactiveMarker) {
      map.on('click', handleMapClick);
    }
    map.on('error', handleStyleError);

    return () => {
      if (interactiveMarker) {
        map.off('click', handleMapClick);
      }
      map.off('error', handleStyleError);
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, interactiveMarker]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!marker || !isValidCoordinate(marker.latitude, marker.longitude)) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }

    const lngLat: [number, number] = [marker.longitude, marker.latitude];

    if (!markerRef.current) {
      const nextMarker = new mapboxgl.Marker({
        color: '#E53935',
        draggable: interactiveMarker,
      })
        .setLngLat(lngLat)
        .addTo(map);

      if (interactiveMarker) {
        nextMarker.on('dragend', () => {
          const pos = nextMarker.getLngLat();
          const lat = Number(pos.lat.toFixed(6));
          const lng = Number(pos.lng.toFixed(6));
          if (onSelectRef.current && isValidCoordinate(lat, lng)) {
            onSelectRef.current({ latitude: lat, longitude: lng });
          }
        });
      }
      markerRef.current = nextMarker;
    } else {
      markerRef.current.setLngLat(lngLat);
    }

    const targetZoom = resolveTargetZoom(zoom, radiusKm);
    map.easeTo({ center: lngLat, zoom: targetZoom, duration: 450 });
  }, [marker, interactiveMarker, radiusKm, zoom]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const applyCircle = () => {
      if (!map.isStyleLoaded()) return;

      if (
        !marker ||
        !isValidCoordinate(marker.latitude, marker.longitude) ||
        !radiusKm ||
        radiusKm <= 0
      ) {
        if (map.getLayer(CIRCLE_FILL_LAYER_ID)) map.removeLayer(CIRCLE_FILL_LAYER_ID);
        if (map.getLayer(CIRCLE_LINE_LAYER_ID)) map.removeLayer(CIRCLE_LINE_LAYER_ID);
        if (map.getSource(CIRCLE_SOURCE_ID)) map.removeSource(CIRCLE_SOURCE_ID);
        return;
      }

      const geojson = createCirclePolygon(marker.latitude, marker.longitude, radiusKm);
      const existingSource = map.getSource(CIRCLE_SOURCE_ID) as mapboxgl.GeoJSONSource | undefined;

      if (existingSource) {
        existingSource.setData(geojson);
      } else {
        map.addSource(CIRCLE_SOURCE_ID, {
          type: 'geojson',
          data: geojson,
        });
        map.addLayer({
          id: CIRCLE_FILL_LAYER_ID,
          type: 'fill',
          source: CIRCLE_SOURCE_ID,
          paint: {
            'fill-color': '#E53935',
            'fill-opacity': 0.1,
          },
        });
        map.addLayer({
          id: CIRCLE_LINE_LAYER_ID,
          type: 'line',
          source: CIRCLE_SOURCE_ID,
          paint: {
            'line-color': '#E53935',
            'line-width': 2,
            'line-dasharray': [2, 2],
            'line-opacity': 0.7,
          },
        });
      }
    };

    if (map.isStyleLoaded()) {
      applyCircle();
      return;
    }

    map.once('load', applyCircle);
    return () => {
      map.off('load', applyCircle);
    };
  }, [marker, radiusKm]);

  if (!token || mapError) {
    return (
      <div className={cn(styles.wrapper, styles.unavailable, className)} role="status">
        <div className={styles.unavailableBox}>
          <MapPinOff size={28} className={styles.unavailableIcon} aria-hidden="true" />
          <strong className={styles.unavailableTitle}>Bản đồ Mapbox chưa khả dụng</strong>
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

      <div
        className={cn(
          styles.controls,
          controlsPlacement === 'bottom-left' && styles.controlsBottomLeft,
        )}
      >
        {onLocateClick && (
          <button
            type="button"
            className={styles.ctrlBtn}
            onClick={onLocateClick}
            disabled={locating}
            aria-label="Lấy vị trí hiện tại"
            title="Vị trí hiện tại"
          >
            <LocateFixed size={17} />
          </button>
        )}
        <button
          type="button"
          className={styles.ctrlBtn}
          onClick={() => mapRef.current?.zoomIn()}
          aria-label="Phóng to bản đồ"
          title="Phóng to"
        >
          <Plus size={17} />
        </button>
        <button
          type="button"
          className={styles.ctrlBtn}
          onClick={() => mapRef.current?.zoomOut()}
          aria-label="Thu nhỏ bản đồ"
          title="Thu nhỏ"
        >
          <Minus size={17} />
        </button>
      </div>
    </div>
  );
}
