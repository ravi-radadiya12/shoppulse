import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Drawer } from './Drawer';

function Harness() {
  const [open, setOpen] = useState(false);
  const [tick, setTick] = useState(0);
  return (
    <div>
      <button onClick={() => setOpen(true)}>Open</button>
      <button onClick={() => setTick(tick + 1)}>Rerender {tick}</button>
      {open ? (
        <Drawer title="Order 1" onClose={() => setOpen(false)}>
          <a href="#x">Inside link</a>
        </Drawer>
      ) : null}
    </div>
  );
}

describe('Drawer focus (R09-02)', () => {
  it('traps Tab inside the dialog and restores focus to the opener on close', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open' });
    opener.focus();
    await user.click(opener);
    const dialog = screen.getByRole('dialog');
    expect(dialog.contains(document.activeElement)).toBe(true);
    for (let i = 0; i < 6; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement), `tab ${i}`).toBe(true);
    }
    await user.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});
