const config = require('../../../src/core/config');
const path = require('path');
const os = require('os');

describe('ConfigManager', () => {
    test('should load default configuration', () => {
        expect(config.get('app.name')).toBe('OpenCluely');
        expect(config.get('app.version')).toBe('1.0.0');
    });

    test('should get nested values', () => {
        expect(config.get('window.webPreferences.contextIsolation')).toBe(true);
    });

    test('should return undefined for non-existent keys', () => {
        expect(config.get('non.existent.key')).toBeUndefined();
    });

    test('should have correct preload path', () => {
        const preloadPath = config.get('window.webPreferences.preload');
        expect(preloadPath).toContain('preload.js');
        expect(path.isAbsolute(preloadPath)).toBe(true);
    });

    test('should allow setting values', () => {
        config.set('test.value', 123);
        expect(config.get('test.value')).toBe(123);
    });
});
