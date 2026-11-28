import { expect, test } from 'bun:test';
import { isSameOriginRequest } from './socket-origin';

test('allows same-origin requests', () => {
  const request = new Request('https://app.example/socket.io/', {
    headers: { origin: 'https://app.example' },
  });

  expect(isSameOriginRequest(request)).toBe(true);
});

test('rejects a sibling origin', () => {
  const request = new Request('https://app.example/socket.io/', {
    headers: { origin: 'https://evil.example' },
  });

  expect(isSameOriginRequest(request)).toBe(false);
});

test('uses forwarded origin details behind a TLS proxy', () => {
  const request = new Request('http://127.0.0.1:8000/socket.io/', {
    headers: {
      origin: 'https://app.example',
      'x-forwarded-host': 'app.example',
      'x-forwarded-proto': 'https',
    },
  });

  expect(isSameOriginRequest(request)).toBe(true);
});

test('allows same-origin requests forwarded by the Vite dev proxy', () => {
  const request = new Request('http://localhost:8000/socket.io/', {
    headers: {
      origin: 'http://localhost:5173',
      'x-forwarded-host': 'localhost:5173',
      'x-forwarded-proto': 'http',
    },
  });

  expect(isSameOriginRequest(request)).toBe(true);
});

test('allows non-browser clients without an Origin header', () => {
  const request = new Request('http://localhost:8000/socket.io/');

  expect(isSameOriginRequest(request)).toBe(true);
});

test('rejects malformed or opaque origins', () => {
  expect(
    isSameOriginRequest(
      new Request('http://localhost:8000/socket.io/', { headers: { origin: 'null' } }),
    ),
  ).toBe(false);
  expect(
    isSameOriginRequest(
      new Request('http://localhost:8000/socket.io/', {
        headers: { origin: 'http://localhost:8000', 'x-forwarded-proto': 'ftp' },
      }),
    ),
  ).toBe(false);
});
