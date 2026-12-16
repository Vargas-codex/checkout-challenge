import { DEFAULT_API_TARGET, devApiProxy, stripApiPrefix } from './dev-proxy';
import { parseEnv } from './parse-env';

describe('dev API proxy', () => {
  it('strips the /api prefix before forwarding', () => {
    expect(stripApiPrefix('/api/health')).toBe('/health');
    expect(stripApiPrefix('/api/products/1?x=1')).toBe('/products/1?x=1');
  });

  it('leaves other paths unchanged', () => {
    expect(stripApiPrefix('/apiary')).toBe('/apiary');
    expect(stripApiPrefix('/health')).toBe('/health');
  });

  it('proxies the /api/ prefix to the local API by default', () => {
    const proxy = devApiProxy();
    expect(Object.keys(proxy)).toEqual(['/api/']);
    expect(proxy['/api/']).toMatchObject({ target: DEFAULT_API_TARGET, changeOrigin: true });
    expect(proxy['/api/']?.rewrite('/api/health')).toBe('/health');
  });

  it('accepts another target', () => {
    expect(devApiProxy('http://127.0.0.1:4000')['/api/']?.target).toBe('http://127.0.0.1:4000');
  });

  it('matches the default base URL the SPA calls', () => {
    const healthUrl = `${parseEnv({}).apiBaseUrl}/health`;
    expect(healthUrl.startsWith('/api/')).toBe(true);
    expect(stripApiPrefix(healthUrl)).toBe('/health');
  });
});
