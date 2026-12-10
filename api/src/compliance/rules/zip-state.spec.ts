import { zipToState } from './zip-state';

describe('zipToState', () => {
  it.each([
    ['78701', 'TX'],
    ['10001', 'NY'],
    ['90001', 'CA'],
    ['33101', 'FL'],
    ['60601', 'IL'],
    ['02101', 'MA'],
    ['99501', 'AK'],
    ['96801', 'HI'],
    ['20001', 'DC'],
  ])('resolves %s to %s', (zip, state) => {
    expect(zipToState(zip)).toBe(state);
  });

  it('resolves the 055 carve-out to MA, not VT', () => {
    expect(zipToState('05501')).toBe('MA');
    expect(zipToState('05001')).toBe('VT');
  });

  it('uses only the first five characters (ZIP+4 tolerated)', () => {
    expect(zipToState('78701-1234')).toBe('TX');
  });

  it('returns null for unknown or malformed input', () => {
    expect(zipToState('')).toBeNull();
    expect(zipToState('ABCDE')).toBeNull();
    expect(zipToState('00')).toBeNull();
    expect(zipToState('09001')).toBeNull(); // prefix 090 is an unassigned gap
    expect(zipToState('00200')).toBeNull(); // prefixes 000–004 are unassigned
  });
});
