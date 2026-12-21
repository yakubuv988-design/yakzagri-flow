import { buildCsp, buildConnectSrc, buildFrameSrc } from './middleware';

const getDirective = (csp: string, name: string): string | undefined =>
  csp
    .split('; ')
    .find((directive) => directive === name || directive.startsWith(`${name} `));

describe('buildCsp', () => {
  it('includes the provided nonce in script-src', () => {
    const csp = buildCsp('test-nonce');
    expect(csp).toContain("script-src 'self' 'nonce-test-nonce' 'strict-dynamic'");
  });

  it('serializes directives with spaces and never comma-joined token lists', () => {
    const csp = buildCsp('nonce');
    expect(csp).not.toMatch(/,[^\s]*\s/);
    expect(csp).not.toContain("'self','");
    expect(csp).not.toContain("',");
    expect(csp).not.toContain(', ');
  });

  it('emits base-uri with only self and no nonce', () => {
    const csp = buildCsp('nonce');
    const baseUri = getDirective(csp, 'base-uri');

    expect(baseUri).toBe("base-uri 'self'");
    expect(baseUri).not.toContain('nonce');
  });

  it('allows self, blob:, and IPFS media origins in media-src', () => {
    const csp = buildCsp('nonce');
    const mediaSrc = getDirective(csp, 'media-src');

    expect(mediaSrc).toBeDefined();
    expect(mediaSrc).toContain("'self'");
    expect(mediaSrc).toContain('blob:');
    expect(mediaSrc).toMatch(/https?:\/\//);
  });

  it('restricts frame-src to approved Freighter and Stellar domains', () => {
    const csp = buildCsp('nonce');
    const frameSrc = getDirective(csp, 'frame-src');

    expect(frameSrc).toBeDefined();
    expect(frameSrc).toContain("'self'");
    expect(frameSrc).toContain('https://freighter.app');
    expect(frameSrc).toContain('https://www.freighter.app');
    expect(frameSrc).toContain('https://stellar.org');
    expect(frameSrc).toContain('https://www.stellar.org');
    expect(frameSrc).toContain('https://accountviewer.stellar.org');
  });

  it('does not allow wildcard or broad frame-src origins', () => {
    const csp = buildCsp('nonce');
    const frameSrc = getDirective(csp, 'frame-src') as string;

    expect(frameSrc).not.toContain('*');
    expect(frameSrc).not.toContain('https:');
    expect(frameSrc).not.toContain('http:');
  });

  it('blocks framing of the app itself via frame-ancestors', () => {
    const csp = buildCsp('nonce');
    expect(csp).toContain("frame-ancestors 'none'");
  });
});

describe('buildConnectSrc', () => {
  it('returns an array of sources', () => {
    const sources = buildConnectSrc();
    expect(Array.isArray(sources)).toBe(true);
    expect(sources).toContain("'self'");
  });
});

describe('buildFrameSrc', () => {
  it('returns an array of approved wallet origins', () => {
    const sources = buildFrameSrc();
    expect(Array.isArray(sources)).toBe(true);
    expect(sources).toContain('https://freighter.app');
    expect(sources).not.toContain('*');
  });
});
