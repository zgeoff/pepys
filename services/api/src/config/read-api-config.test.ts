import { expect, test } from 'bun:test';
import { readAPIConfig } from './read-api-config.ts';

test('it reads the store directory and the listen address from the environment', () => {
  const environment = {
    PEPYS_STORE_DIR: '/var/pepys',
    PEPYS_API_HOST: '0.0.0.0',
    PEPYS_API_PORT: '9191',
  };

  expect(readAPIConfig(environment)).toStrictEqual({
    ok: true,
    value: {
      storeDirectory: '/var/pepys',
      host: '0.0.0.0',
      port: 9191,
      searchModelDirectory: null,
      mcp: null,
    },
  });
});

test('it listens on 127.0.0.1 and port 8081 when neither is set', () => {
  expect(readAPIConfig({ PEPYS_STORE_DIR: '/var/pepys' })).toStrictEqual({
    ok: true,
    value: {
      storeDirectory: '/var/pepys',
      host: '127.0.0.1',
      port: 8081,
      searchModelDirectory: null,
      mcp: null,
    },
  });
});

test('it listens on 127.0.0.1 and port 8081 when both are set to an empty value', () => {
  const environment = { PEPYS_STORE_DIR: '/var/pepys', PEPYS_API_HOST: '', PEPYS_API_PORT: '' };

  expect(readAPIConfig(environment)).toStrictEqual({
    ok: true,
    value: {
      storeDirectory: '/var/pepys',
      host: '127.0.0.1',
      port: 8081,
      searchModelDirectory: null,
      mcp: null,
    },
  });
});

test.each([
  ['port zero', '0'],
  ['a port above 65535', '65536'],
  ['exponent notation', '1e3'],
  ['a hexadecimal number', '0x50'],
])('it refuses %s as the port', (_label, portText) => {
  expect(readAPIConfig({ PEPYS_STORE_DIR: '/var/pepys', PEPYS_API_PORT: portText })).toStrictEqual({
    ok: false,
    failure: ['PEPYS_API_PORT is not a port number'],
  });
});

test('it names each variable that is missing or wrong', () => {
  expect(readAPIConfig({ PEPYS_API_PORT: 'harbour' })).toStrictEqual({
    ok: false,
    failure: ['PEPYS_STORE_DIR is not set', 'PEPYS_API_PORT is not a port number'],
  });
});

test('it reads what /mcp needs once the public URL is set', () => {
  const environment = {
    PEPYS_STORE_DIR: '/var/pepys',
    PEPYS_API_PUBLIC_URL: 'https://pepys.example.com',
    PEPYS_AUTH_DIR: '/var/pepys-auth',
    PEPYS_API_ALLOWED_HOSTS: 'api.internal.example.com, api.example.com',
    PEPYS_API_TRUST_FORWARDED_FROM: '10.0.0.7',
  };

  expect(readAPIConfig(environment)).toStrictEqual({
    ok: true,
    value: {
      storeDirectory: '/var/pepys',
      host: '127.0.0.1',
      port: 8081,
      searchModelDirectory: null,
      mcp: {
        publicURL: 'https://pepys.example.com',
        authDirectory: '/var/pepys-auth',
        allowedHosts: ['api.internal.example.com', 'api.example.com'],
        trustForwardedFrom: ['10.0.0.7'],
        serviceTokensFile: null,
      },
    },
  });
});

test('it reads the service-token file beside the public URL', () => {
  const environment = {
    PEPYS_STORE_DIR: '/var/pepys',
    PEPYS_API_PUBLIC_URL: 'https://pepys.example.com',
    PEPYS_AUTH_DIR: '/var/pepys-auth',
    PEPYS_API_SERVICE_TOKENS_FILE: '/etc/pepys/service-tokens.json',
  };

  expect(readAPIConfig(environment)).toStrictEqual({
    ok: true,
    value: {
      storeDirectory: '/var/pepys',
      host: '127.0.0.1',
      port: 8081,
      searchModelDirectory: null,
      mcp: {
        publicURL: 'https://pepys.example.com',
        authDirectory: '/var/pepys-auth',
        allowedHosts: [],
        trustForwardedFrom: [],
        serviceTokensFile: '/etc/pepys/service-tokens.json',
      },
    },
  });
});

test('it refuses a public URL without the folder of the OAuth database', () => {
  const environment = {
    PEPYS_STORE_DIR: '/var/pepys',
    PEPYS_API_PUBLIC_URL: 'https://pepys.example.com',
  };

  expect(readAPIConfig(environment)).toStrictEqual({
    ok: false,
    failure: ['PEPYS_AUTH_DIR is not set, and PEPYS_API_PUBLIC_URL needs it'],
  });
});

test('it refuses a service-token file without a public URL', () => {
  const environment = {
    PEPYS_STORE_DIR: '/var/pepys',
    PEPYS_API_SERVICE_TOKENS_FILE: '/etc/pepys/service-tokens.json',
  };

  expect(readAPIConfig(environment)).toStrictEqual({
    ok: false,
    failure: ['PEPYS_API_PUBLIC_URL is not set, and PEPYS_API_SERVICE_TOKENS_FILE needs it'],
  });
});

test('it takes the model folder of search by meaning once telemetry is off', () => {
  const config = readAPIConfig({
    PEPYS_STORE_DIR: '/var/lib/harbour/store',
    PEPYS_SEARCH_MODEL_DIR: '/var/lib/harbour/model',
    ORT_DISABLE_TELEMETRY: '1',
  });

  expect(config).toMatchObject({
    ok: true,
    value: { searchModelDirectory: '/var/lib/harbour/model' },
  });
});

test.each([[undefined], [''], ['0'], ['true']])(
  'it refuses the model folder while ORT_DISABLE_TELEMETRY is %p',
  (telemetry) => {
    const config = readAPIConfig({
      PEPYS_STORE_DIR: '/var/lib/harbour/store',
      PEPYS_SEARCH_MODEL_DIR: '/var/lib/harbour/model',
      ORT_DISABLE_TELEMETRY: telemetry,
    });

    expect(config).toStrictEqual({
      ok: false,
      failure: ['ORT_DISABLE_TELEMETRY is not 1, and PEPYS_SEARCH_MODEL_DIR needs it'],
    });
  },
);
