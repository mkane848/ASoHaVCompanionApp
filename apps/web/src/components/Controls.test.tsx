// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { Stepper } from './Stepper.js';
import { RemoveButton } from './RemoveButton.js';
import { Loading } from './Loading.js';

// GitHub #236/#238/#239 (0.89.0): one counter, one ×, one loading message.
afterEach(cleanup);

function StepperHarness({ start = 1, max }: { start?: number; max?: number }) {
  const [value, setValue] = useState(start);
  return <Stepper label="Wealth" value={value} max={max} onChange={setValue} />;
}

describe('Stepper', () => {
  it('names its buttons after the label and announces the value', () => {
    render(<StepperHarness start={2} />);
    expect(screen.getByRole('group', { name: 'Wealth' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Increase Wealth' }));
    const value = screen.getByText('3');
    expect(value.getAttribute('aria-live')).toBe('polite');
  });

  it('stops at min and max, disabling the button that would pass them', () => {
    render(<StepperHarness start={1} max={2} />);
    const down = screen.getByRole('button', { name: 'Decrease Wealth' }) as HTMLButtonElement;
    const up = screen.getByRole('button', { name: 'Increase Wealth' }) as HTMLButtonElement;
    fireEvent.click(down);
    expect(screen.getByText('0')).toBeTruthy();
    expect(down.disabled).toBe(true);
    fireEvent.click(up);
    fireEvent.click(up);
    expect(screen.getByText('2')).toBeTruthy();
    expect(up.disabled).toBe(true);
  });

  it('read-only shows the value with no buttons', () => {
    render(<Stepper label="Wealth" value={4} onChange={vi.fn()} readOnly />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.getByText('4')).toBeTruthy();
  });
});

describe('RemoveButton', () => {
  it('asks before removing something a player wrote, and Cancel keeps it', () => {
    const onRemove = vi.fn();
    render(<RemoveButton label="Remove reminder: Watch the door" onRemove={onRemove} confirm={{ title: 'Remove this Reminder?', body: 'Gone.' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove reminder: Watch the door' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(onRemove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onRemove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Remove reminder: Watch the door' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('removes at once when there is nothing to lose', () => {
    const onRemove = vi.fn();
    render(<RemoveButton label="Remove this Development" onRemove={onRemove} confirm={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove this Development' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Loading', () => {
  it('is a status message', () => {
    render(<Loading variant="inline" />);
    expect(screen.getByRole('status').textContent).toBe('Loading…');
  });
});
