// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MarkdownRenderer } from './markdown-renderer';
import { TooltipProvider } from '../Tooltip';

afterEach(cleanup);

describe('production MarkdownRenderer security', () => {
  it.each(['javascript:alert(1)', 'data:text/html,<script/>', 'vbscript:alert(1)', 'java&#x09;script:alert(1)'])(
    'rejects executable link %s and preserves its text',
    url => {
      render(<MarkdownRenderer>{`[unsafe](${url})`}</MarkdownRenderer>);
      expect(screen.getByText('unsafe').getAttribute('href')).toBe('');
    },
  );
  it.each(['http://example.com', 'https://example.com', 'mailto:test@example.com'])('keeps safe link %s', url => {
    render(<MarkdownRenderer>{`[safe](${url})`}</MarkdownRenderer>);
    expect(screen.getByText('safe').getAttribute('href')).toBe(url);
  });
  it('prevents opener access on external links', () => {
    render(<MarkdownRenderer>{'[safe](https://example.com)'}</MarkdownRenderer>);
    expect(screen.getByRole('link').getAttribute('rel')).toContain('noopener');
  });
  it('rejects executable image sources', () => {
    render(<MarkdownRenderer>{'![alt text](javascript:alert(1))'}</MarkdownRenderer>);
    const img = screen.getByAltText('alt text');
    expect(img.getAttribute('src') ?? '').toBe('');
  });
  it.each(['<img src=x onerror=alert(1)>', '`<img src=x onerror=alert(1)>`'])(
    'renders raw HTML and inline code as inert text',
    payload => {
      const { container } = render(
        <TooltipProvider>
          <MarkdownRenderer>{payload}</MarkdownRenderer>
        </TooltipProvider>,
      );
      expect(container.querySelector('img, script, [onerror]')).toBeNull();
      expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
    },
  );
});
