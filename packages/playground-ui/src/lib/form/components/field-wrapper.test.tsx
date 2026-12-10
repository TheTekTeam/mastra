// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FieldWrapper } from './field-wrapper';

afterEach(cleanup);

describe('FieldWrapper group errors', () => {
  it.each(['object', 'array', 'record'])('renders rich errors for %s fields', type => {
    render(
      <FieldWrapper
        id="group"
        label="Group"
        field={{ key: 'group', type, required: false }}
        error={<strong>Invalid group</strong>}
      >
        <div>Group content</div>
      </FieldWrapper>,
    );
    expect(screen.getByRole('alert').textContent).toBe('Invalid group');
    expect(screen.getByText('Invalid group').tagName).toBe('STRONG');
  });
});
