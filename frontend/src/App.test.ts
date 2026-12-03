import { describe, expect, it } from 'vitest';
import { APP_NAME } from '@shoppulse/shared';

describe('frontend', () => {
  it('can import the shared package', () => {
    expect(APP_NAME).toBe('ShopPulse');
  });
});
