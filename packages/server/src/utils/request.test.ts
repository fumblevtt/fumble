import { expect, test } from 'bun:test';
import { isSecureRequest } from './request';

test('a plain http request is not secure', () => {
  expect(isSecureRequest(new Request('http://192.168.0.10:30000/api/auth/login'))).toBe(false);
});

test('a direct https request is secure', () => {
  expect(isSecureRequest(new Request('https://vtt.example/api/auth/login'))).toBe(true);
});

test('a request forwarded by a TLS proxy is secure', () => {
  const request = new Request('http://127.0.0.1:30000/api/auth/login', {
    headers: { 'x-forwarded-proto': 'https' },
  });
  expect(isSecureRequest(request)).toBe(true);
});

test('a request forwarded over http is not secure', () => {
  const request = new Request('http://localhost:8000/api/auth/login', {
    headers: { 'x-forwarded-proto': 'http' },
  });
  expect(isSecureRequest(request)).toBe(false);
});
