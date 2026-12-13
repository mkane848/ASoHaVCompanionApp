// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { defaultStatBlock, type Library } from '@asohav/shared';
import { AddParticipantModal } from './AddParticipantModal.js';

afterEach(cleanup);

function setup(onAddEnemy = vi.fn()) {
  const library = { enemies: [], villains: [], npcs: [], settings: {} } as unknown as Library;
  render(<AddParticipantModal library={library} availableCharacters={[]} heroCount={0} enemyThreats={[]} onAddPC={vi.fn()} onAddEnemy={onAddEnemy} onClose={vi.fn()} />);
  return screen.getAllByRole('tab');
}

describe('AddParticipantModal tablist', () => {
  it('uses a roving tabindex: only the selected tab is in the tab order', () => {
    const tabs = setup();
    expect(tabs.map((t) => t.getAttribute('tabindex'))).toEqual(['-1', '0', '-1', '-1', '-1']); // Enemies is first with no heroes
  });

  it('moves selection and focus with Arrow, Home and End keys', () => {
    const tabs = setup();
    fireEvent.keyDown(tabs[1], { key: 'ArrowRight' });
    expect(tabs[2].getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(tabs[2]);
    fireEvent.keyDown(tabs[2], { key: 'End' });
    expect(tabs[4].getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(tabs[4], { key: 'ArrowRight' });
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(tabs[0], { key: 'ArrowLeft' });
    expect(tabs[4].getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(tabs[4], { key: 'Home' });
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
  });
});

describe('AddParticipantModal ad-hoc enemy', () => {
  it('adds nothing until it has a name, then sends the profile defaults', async () => {
    const onAddEnemy = vi.fn();
    const tabs = setup(onAddEnemy);
    fireEvent.click(tabs[4]);
    const add = screen.getByRole('button', { name: 'Add' });
    expect((add as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  Cave Bear ' } });
    fireEvent.change(screen.getByLabelText('Profile'), { target: { value: 'Elite' } });
    fireEvent.click(add);
    await waitFor(() => expect(onAddEnemy).toHaveBeenCalledWith({ RefId: '', Name: 'Cave Bear', Stats: defaultStatBlock('Elite') }, false));
  });

  it('sends a Minion count and the library choice, and keeps them across a tab switch', async () => {
    const onAddEnemy = vi.fn();
    const tabs = setup(onAddEnemy);
    fireEvent.click(tabs[4]);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Brigand' } });
    fireEvent.change(screen.getByLabelText('Profile'), { target: { value: 'Minion' } });
    fireEvent.change(screen.getByLabelText('How many?'), { target: { value: '5' } });
    fireEvent.click(screen.getByLabelText('Save this enemy to the Enemies library for reuse'));
    fireEvent.click(tabs[1]);
    fireEvent.click(tabs[4]);
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Brigand');
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(onAddEnemy).toHaveBeenCalledWith({ RefId: '', Name: 'Brigand', Stats: defaultStatBlock('Minion'), MinionCount: 5 }, true));
  });
});
