import { createRef } from 'react';
import { describe, expect, it } from 'vitest';
import { TimelineMapSurface } from '@/components/timeline/TimelineMapSurface';
import { html } from './render';

describe('TimelineMapSurface', () => {
  it('renders an empty map surface without requiring native map services', () => {
    const out = html(
      <TimelineMapSurface
        mapRef={createRef()}
        initialRegion={{ latitude: 19, longitude: 72, latitudeDelta: 0.1, longitudeDelta: 0.1 }}
        clusters={[]}
        selectedId={null}
        route={[]}
        locale="en-IN"
        onRegionChange={() => {}}
        onPressCluster={() => {}}
      />,
    );
    expect(out).not.toBe('');
  });
});
