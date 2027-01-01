import React, { useEffect, useRef, useState } from 'react';
import { asset } from '../utils/asset.js';

/**
 * The live map of the campus: move, zoom, and numbered circles that stay on their building.
 *
 * The surroundings come from the free satellite map of Esri, which has no close-up of Okatana.
 * So the school's own picture (public/campus-map.jpg, with the names of the buildings) lies on top,
 * at its true place: BOUNDS was found by matching the roofs in both pictures.
 * Google's map would need an API key and a billing account.
 */
const BOUNDS = { north: -17.741586, west: 15.712473, south: -17.742369, east: 15.713943 };
const TILES = 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const CREDIT = 'Satellite map © <a href="https://www.esri.com">Esri</a>, Maxar, Earthstar Geographics, GIS community | Campus: Google Earth, labels by the school';

/** Percent of the campus picture to a place on earth. */
const place = ({ x, y }) => [BOUNDS.north + ((BOUNDS.south - BOUNDS.north) * y) / 100, BOUNDS.west + ((BOUNDS.east - BOUNDS.west) * x) / 100];
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function CampusMap({ stops, activeId, onSelect }) {
  const box = useRef(null);
  const state = useRef({ markers: {} });
  const select = useRef(onSelect);
  select.current = onSelect;
  const [hint, setHint] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let open = true;
    let timer;
    const own = state.current;
    const wrap = box.current.parentElement;
    const say = (text) => {
      setHint(text);
      clearTimeout(timer);
      timer = setTimeout(() => setHint(''), 1400);
    };
    // A page with a map must still scroll: the wheel zooms with Ctrl, a phone moves the map with two fingers.
    const wheel = (event) => {
      if (!own.map) return;
      if (event.ctrlKey || event.metaKey) own.map.scrollWheelZoom.enable();
      else {
        own.map.scrollWheelZoom.disable();
        say(/Mac/.test(navigator.platform) ? 'Hold ⌘ and scroll to zoom' : 'Hold Ctrl and scroll to zoom');
      }
    };
    const touch = (event) => event.touches.length === 1 && own.moved && say('Use two fingers to move the map');
    const start = () => { own.moved = false; setTimeout(() => { own.moved = true; }, 60); };
    wrap.addEventListener('wheel', wheel, { capture: true, passive: true });
    wrap.addEventListener('touchstart', start, { passive: true });
    wrap.addEventListener('touchmove', touch, { passive: true });

    Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')])
      .then(([module]) => {
        if (!open) return;
        const L = module.default || module;
        const bounds = L.latLngBounds([BOUNDS.south, BOUNDS.west], [BOUNDS.north, BOUNDS.east]);
        const finger = window.matchMedia('(pointer: coarse)').matches;
        const map = L.map(box.current, {
          zoomControl: false,
          scrollWheelZoom: false,
          dragging: !finger,
          zoomSnap: 0.25,
          zoomDelta: 1,
          minZoom: 12,
          maxZoom: 20.5,
          maxBounds: bounds.pad(60),
          attributionControl: false,
          zoomAnimation: !calm(),
          fadeAnimation: !calm()
        });
        own.map = map;
        own.home = (animate) => {
          // On a wide screen the description lies on the right side of the map.
          const wide = wrap.clientWidth >= 860;
          map.fitBounds(bounds, { paddingTopLeft: [12, 12], paddingBottomRight: [wide ? 364 : 12, 12], animate: animate && !calm() });
        };
        own.home(false);
        L.control.attribution({ prefix: false, position: 'bottomleft' }).addAttribution(CREDIT).addTo(map);
        L.control.zoom({ position: 'topleft', zoomInTitle: 'Zoom in', zoomOutTitle: 'Zoom out' }).addTo(map);
        L.tileLayer(TILES, { maxNativeZoom: 17, maxZoom: 20.5 }).addTo(map);
        L.imageOverlay(asset('campus-map.jpg'), bounds, { className: 'campus-map__picture', alt: 'Okatana Secondary School from above, with the names of the buildings' }).addTo(map);
        stops.forEach((stop, index) => {
          const icon = L.divIcon({ className: 'hotspot', iconSize: [34, 34], html: `<span class="hotspot__pulse" aria-hidden="true"></span><span class="hotspot__dot" aria-hidden="true">${index + 1}</span>` });
          const marker = L.marker(place(stop), { icon, riseOnHover: true }).addTo(map).bindTooltip(stop.label, { direction: 'top', offset: [0, -14] });
          marker.on('click', () => select.current(stop.id));
          marker.getElement().setAttribute('aria-label', `${index + 1}. ${stop.label}`);
          own.markers[stop.id] = marker;
        });
        own.paint?.();
        own.resize = new ResizeObserver(() => map.invalidateSize());
        own.resize.observe(box.current);
      })
      .catch((error) => {
        console.warn('The live map did not load:', error.message);
        if (open) setFailed(true);
      });

    return () => {
      open = false;
      clearTimeout(timer);
      wrap.removeEventListener('wheel', wheel, { capture: true });
      wrap.removeEventListener('touchstart', start);
      wrap.removeEventListener('touchmove', touch);
      own.resize?.disconnect();
      own.map?.remove();
      state.current = { markers: {} };
    };
  }, [stops]);

  useEffect(() => {
    const own = state.current;
    own.paint = () =>
      stops.forEach((stop) => {
        const marker = own.markers[stop.id];
        const element = marker?.getElement();
        if (!element) return;
        element.classList.toggle('is-active', stop.id === activeId);
        element.setAttribute('aria-pressed', String(stop.id === activeId));
        marker.setZIndexOffset(stop.id === activeId ? 1000 : 0);
        // A stop that was chosen from the list must be seen on the map.
        if (stop.id === activeId && own.shown && own.shown !== activeId) {
          const wide = own.map.getSize().x >= 860;
          own.map.panInside(marker.getLatLng(), { paddingTopLeft: [60, 50], paddingBottomRight: [wide ? 390 : 50, 50], animate: !calm() });
        }
      });
    own.paint();
    own.shown = activeId;
  }, [stops, activeId]);

  if (failed) return <img className="campus-map__image" src={asset('campus-map.jpg')} alt="Okatana Secondary School from above, with the names of the buildings" />;
  return (
    <>
      <div ref={box} className="campus-map__live" role="region" aria-label="Map of the campus" />
      <button type="button" className="campus-map__home" onClick={() => state.current.home?.(true)}>
        Back to the school
      </button>
      <div className={`campus-map__hint ${hint ? 'is-on' : ''}`} aria-hidden="true">
        {hint}
      </div>
    </>
  );
}
