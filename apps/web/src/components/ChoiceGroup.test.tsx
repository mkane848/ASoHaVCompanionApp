// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { ChoiceGroup } from './ChoiceGroup.js';
import { TierChoiceRow } from '../features/sheet/TierChoiceRow.js';

// GitHub #237/#235 (0.88.0): a choice row must announce what is chosen, and the tier labels have one spelling.
afterEach(cleanup);

const OPTIONS = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta', disabled: true },
  { value: 'c', label: 'Gamma' },
] as const;

function Harness({ onChange }: { onChange?: (v: string) => void }) {
  const [value, setValue] = useState<string | null>(null);
  return <ChoiceGroup label="Pick one" options={OPTIONS} value={value} onChange={(v) => { setValue(v); onChange?.(v); }} />;
}

describe('ChoiceGroup', () => {
  it('is a labelled radio group whose chosen option is aria-checked', () => {
    render(<Harness />);
    const group = screen.getByRole('radiogroup', { name: 'Pick one' });
    expect(group).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Gamma' }));
    expect(screen.getByRole('radio', { name: 'Gamma' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: 'Alpha' }).getAttribute('aria-checked')).toBe('false');
  });

  it('has one tab stop, on the first enabled option until something is chosen', () => {
    render(<Harness />);
    const tabbable = screen.getAllByRole('radio').filter((r) => r.getAttribute('tabindex') === '0');
    expect(tabbable.map((r) => r.textContent)).toEqual(['Alpha']);
  });

  it('moves and chooses with the arrow keys, skipping disabled options and wrapping', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Alpha' }), { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('c');
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Gamma' }), { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('a');
    expect(document.activeElement?.textContent).toBe('Alpha');
  });
});

describe('TierChoiceRow', () => {
  it('labels the tiers 10+, 7–9 and 6− and announces the chosen one', () => {
    render(<TierChoiceRow chosen="Tier1" onChoose={vi.fn()} />);
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['10+', '7–9', '6−']);
    expect(screen.getByRole('radio', { name: '6−' }).getAttribute('aria-checked')).toBe('true');
  });

  it('without a chosen value is a row of one-tap actions, not a radio group', () => {
    const onChoose = vi.fn();
    render(<TierChoiceRow onChoose={onChoose} />);
    expect(screen.queryByRole('radiogroup')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '7–9' }));
    expect(onChoose).toHaveBeenCalledWith('Tier2');
  });
});
