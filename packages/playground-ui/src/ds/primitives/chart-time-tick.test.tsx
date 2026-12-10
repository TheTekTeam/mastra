// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ChartTimeTick } from './chart-time-tick';

afterEach(cleanup);

const props = { payload: { value: '12:00', index: 1 }, picked: new Set([1]), count: 3, plotWidth: 200 };

describe('ChartTimeTick coordinates', () => {
  it('places numeric string coordinates identically to numbers', () => {
    const { container, rerender } = render(
      <svg>
        <ChartTimeTick {...props} x={100} y={20} />
      </svg>,
    );
    const numeric = container.querySelector('text')?.outerHTML;
    expect(numeric).toBeTruthy();
    rerender(
      <svg>
        <ChartTimeTick {...props} x="100" y="20" />
      </svg>,
    );
    expect(container.querySelector('text')?.outerHTML).toBe(numeric);
  });

  it('omits invalid coordinates instead of rendering NaN', () => {
    const { container } = render(
      <svg>
        <ChartTimeTick {...props} x="invalid" y={20} />
      </svg>,
    );
    expect(container.querySelector('text')).toBeNull();
  });
});
