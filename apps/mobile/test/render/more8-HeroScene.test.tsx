import { describe, expect, it } from 'vitest';
import { HeroScene } from '@/components/home/HeroScene';
import { Scene } from '@/lib/scene';
import { html } from './render';

describe('HeroScene', () => {
  it('omits scenery when the measured frame has no area', () => {
    expect(
      html(
        <HeroScene
          scene={Scene.Morning}
          width={0}
          height={300}
          horizon={180}
          headerBottom={60}
          pageColor="#fff"
        />,
      ),
    ).not.toContain('<svg');
  });

  it('draws a sized scene with optional shade and haze', () => {
    const out = html(
      <HeroScene
        scene={Scene.Morning}
        width={390}
        height={500}
        horizon={250}
        headerBottom={80}
        shade
        haze
        pageColor="#fff"
      />,
    );
    expect(out).toContain('height:500px');
    expect(out).toContain('background-color:rgba(252,232,200,1.00)');
  });
});
